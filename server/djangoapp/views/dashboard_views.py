
from django.http import JsonResponse
import json
import logging
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from decimal import Decimal
from datetime import datetime, timedelta
from django.utils import timezone
from collections import defaultdict

from .budgets_views import get_budgets_data
from .incomes_views import get_income_data, rollover_recurring_incomes

from ..restapi import get_request, post_request, patch_request, delete_request
from ..services.date_filter import get_date_bounds, get_period_label, get_period_display_dates
from ..services.subscription_service import (
    _parse_api_date,
    get_first_billing_date,
    get_next_billing_date,
)
from ..services.api_adapters import (
    transaction_from_row,
    subscription_from_row,
    subscription_payment_from_row,
    get_username,
    get_user_first_name,
    get_user_last_name,
    get_user_email,
    get_user_data
)

logger = logging.getLogger(__name__)

def _iso_date(dt):
    """Normalize a datetime or date into a plain YYYY-MM-DD string."""
    return dt.date().isoformat() if hasattr(dt, "date") else dt.isoformat()

def _group_daily(transactions):
    """Single bar for today"""
    today = timezone.now().date()
    total = sum((Decimal(str(t["amount"])) for t in transactions if t["date"] == today.isoformat()), Decimal('0'))
    return [{
        "label": "Today",
        "date": today.isoformat(),
        "total": float(total)
    }]

def _group_by_day(transactions, days: int):
    """Group by each day for the last N days"""
    today = timezone.now().date()
    start_date = today - timedelta(days=days - 1)

    # Create lookup dict for totals by date
    data_by_date = defaultdict(Decimal)
    for t in transactions:
        if t["date"]:
            data_by_date[t["date"]] += Decimal(str(t["amount"]))

    result = []
    current = start_date
    while current <= today:
        date_str = current.isoformat()
        result.append({
            "label": current.strftime("%b %d"),
            "date": date_str,
            "total": float(data_by_date.get(date_str, 0))
        })
        current += timedelta(days=1)

    return result

def _group_by_month(transactions):
    """Group by each month for the last 12 months"""
    today = timezone.now().date()

    # Create lookup dict for totals by month (year-month)
    data_by_month = defaultdict(Decimal)
    for t in transactions:
        if t["date"]:
            try:
                # Handle datetime strings by splitting on 'T' and taking just the date part
                date_str = t["date"]
                if isinstance(date_str, str):
                    date_str = date_str.split('T')[0]
                date_obj = datetime.fromisoformat(date_str).date()
                month_key = (date_obj.year, date_obj.month)
                data_by_month[month_key] += Decimal(str(t["amount"]))
            except ValueError:
                pass

    result = []
    for i in range(11, -1, -1):
        year = today.year
        month = today.month - i
        # Adjust for negative months
        while month <= 0:
            month += 12
            year -= 1

        month_date = datetime(year, month, 1).date()
        month_key = (year, month)
        total = data_by_month.get(month_key, 0)

        result.append({
            "label": month_date.strftime("%b"),
            "date": month_date.isoformat(),
            "total": float(total)
        })

    return result

def _group_by_year(transactions):
    """Group by each year"""
    # Create lookup dict for totals by year
    data_by_year = defaultdict(Decimal)
    for t in transactions:
        if t["date"]:
            try:
                # Handle datetime strings by splitting on 'T' and taking just the date part
                date_str = t["date"]
                if isinstance(date_str, str):
                    date_str = date_str.split('T')[0]
                date_obj = datetime.fromisoformat(date_str).date()
                year_key = date_obj.year
                data_by_year[year_key] += Decimal(str(t["amount"]))
            except ValueError:
                pass

    result = []
    for year, total in sorted(data_by_year.items(), reverse=True):
        result.append({
            "label": str(year),
            "date": f"{year}-01-01",
            "total": float(total)
        })

    return result

def get_transactions_chart_data(user, period: str):
    """
    Returns transactions and paid subscription payments grouped by appropriate time granularity (chart data).
    Mirrors the logic from the original service but uses API calls.
    """
    # Get raw transactions data from API
    transaction_params = {"user_id": user.id}

    transactions = list(get_request("transactions/", **transaction_params) or [])
    subscription_payments = get_request("subscription-payments/", **transaction_params) or []
    for p in subscription_payments:
        if not p.get("is_paid", True):
            continue
        pay_date = p.get("due_date") or p.get("paid_date")
        if pay_date:
            transactions.append({
                "date": str(pay_date).split("T")[0],
                "amount": p.get("amount", 0),
            })

    if period == "daily":
        return _group_daily(transactions)
    elif period == "weekly":
        return _group_by_day(transactions, days=7)
    elif period == "monthly":
        return _group_by_day(transactions, days=30)  # Approximate month
    elif period == "yearly":
        return _group_by_year(transactions)
    elif period == "total":
        return _group_by_year(transactions)  # Group by year for total view
    else:
        # Default to monthly
        return _group_by_day(transactions, days=30)

def compute_spending_by_category(user, period: str):
    """
    Combines transactions and subscription payments by category.
    Mirrors the logic from the original service but uses API calls.
    """
    # Get date bounds for filtering
    start, end = get_date_bounds(period)

    # Initialize category totals
    category_totals = defaultdict(lambda: {
        "transactions": 0.0,
        "subscriptions": 0.0,
        "total": 0.0
    })

    # Get transactions for the period
    transaction_params = {"user_id": user.id}
    if start and end:
        transaction_params["date__gte"] = _iso_date(start)
        transaction_params["date__lte"] = _iso_date(end)
    transactions = get_request("transactions/", **transaction_params) or []

    # Process transactions by category
    for t in transactions:
        category = t.get("category") or "Uncategorized"
        amount = float(t.get("amount", 0))
        category_totals[category]["transactions"] += amount
        category_totals[category]["total"] += amount

    # Get subscription payments for the period
    payment_params = {"user_id": user.id}
    if start and end:
        payment_params["due_date__gte"] = _iso_date(start)
        payment_params["due_date__lte"] = _iso_date(end)
    subscription_payments = get_request("subscription-payments/", **payment_params) or []

    # Pre-fetch active subscriptions once to avoid N+1 API requests
    active_subs = get_request("subscriptions/", user_id=user.id, status="active") or []
    subs_by_id = {s["id"]: s for s in active_subs if s.get("id") is not None}

    # Process subscription payments by category
    for p in subscription_payments:
        if not p.get("is_paid", True):
            continue
        subscription_id = p.get("subscription_id") or p.get("subscription")
        if not subscription_id:
            continue

        subscription_row = subs_by_id.get(subscription_id)
        if not subscription_row:
            continue

        category = subscription_row.get("category") or "Uncategorized"

        amount = float(p.get("amount", 0))
        category_totals[category]["subscriptions"] += amount
        category_totals[category]["total"] += amount

    # Calculate grand total and percentages
    grand_total = sum(cat["total"] for cat in category_totals.values())

    result = []
    for category, data in category_totals.items():
        result.append({
            "category": category,
            "total": data["total"],
            "transactions": data["transactions"],
            "subscriptions": data["subscriptions"],
            "percentage": round((data["total"] / grand_total) * 100, 1) if grand_total > 0 else 0
        })

    # Sort by total descending
    result.sort(key=lambda x: x["total"], reverse=True)

    return {
        "categories": result,
        "total": grand_total,
        "transaction_total": sum(cat["transactions"] for cat in result),
        "subscription_total": sum(cat["subscriptions"] for cat in result)
    }


def _compute_period_comparison_and_kpis(user, period, categories, income):
    """Compute period-over-period spending trend and financial health KPIs."""
    today = timezone.now().date()
    start, end = get_date_bounds(period)
    current_spent = round(float(categories.get("total", 0) or 0), 2)

    # Match Remaining Balance / Net Cash Flow and Savings Rate to the active income cycle + carry-over
    total_income = round(float(income.get("total_income", 0) or 0), 2)
    carryover = round(float(income.get("carryover", 0) or 0), 2)
    income_spent = round(float(income.get("total_spent", 0) or 0), 2)
    cycle_net = round(float(income.get("cycle_net", total_income - income_spent) or 0), 2)
    net_cash_flow = round(float(income.get("remaining", total_income + carryover - income_spent) or 0), 2)
    savings_rate = (
        round(((total_income - income_spent) / total_income) * 100, 1)
        if total_income > 0
        else None
    )

    cat_list = categories.get("categories") or []
    top_category = cat_list[0] if cat_list else None

    previous_spent = None
    delta_amount = None
    delta_percent = None

    if start and end:
        start_d = start.date() if hasattr(start, "date") else start
        end_d = end.date() if hasattr(end, "date") else end
        span_days = max(1, (end_d - start_d).days + 1)
        prev_end = start_d - timedelta(days=1)
        prev_start = prev_end - timedelta(days=span_days - 1)

        prev_txs = get_request(
            "transactions/",
            user_id=user.id,
            date__gte=prev_start.isoformat(),
            date__lte=prev_end.isoformat(),
        ) or []
        active_subs = get_request("subscriptions/", user_id=user.id, status="active") or []
        sub_ids = {s["id"] for s in active_subs if s.get("id") is not None}
        prev_payments = [
            p
            for p in (
                get_request(
                    "subscription-payments/",
                    user_id=user.id,
                    due_date__gte=prev_start.isoformat(),
                    due_date__lte=prev_end.isoformat(),
                )
                or []
            )
            if p.get("is_paid", True)
            and (p.get("subscription_id") or p.get("subscription")) in sub_ids
        ]

        prev_tx_sum = sum(float(t.get("amount", 0) or 0) for t in prev_txs)
        prev_sub_sum = sum(float(p.get("amount", 0) or 0) for p in prev_payments)
        previous_spent = round(prev_tx_sum + prev_sub_sum, 2)
        delta_amount = round(current_spent - previous_spent, 2)
        if previous_spent > 0:
            delta_percent = round(((current_spent - previous_spent) / previous_spent) * 100, 1)
        elif current_spent > 0:
            delta_percent = 100.0
        else:
            delta_percent = 0.0
    else:
        span_days = 30
        all_txs = get_request("transactions/", user_id=user.id) or []
        tx_dates = []
        for t in all_txs:
            d = _parse_api_date(t.get("date"))
            if d:
                tx_dates.append(d)
        if tx_dates:
            span_days = max(1, (today - min(tx_dates)).days + 1)

    daily_average_spend = round(current_spent / max(1, span_days), 2)

    period_compare_labels = {
        "daily": "vs yesterday",
        "weekly": "vs prior 7 days",
        "monthly": "vs prior 30 days",
        "yearly": "vs prior year",
    }

    return (
        {
            "previous_spent": previous_spent,
            "delta_amount": delta_amount,
            "delta_percent": delta_percent,
            "label": period_compare_labels.get(period),
        },
        {
            "period_spent": current_spent,
            "income_spent": income_spent,
            "carryover": carryover,
            "cycle_net": cycle_net,
            "net_cash_flow": net_cash_flow,
            "savings_rate": savings_rate,
            "daily_average_spend": daily_average_spend,
            "top_category": top_category,
            "cycle_label": income.get("cycle_label"),
        },
    )


def _get_recent_activity(user):
    """Return latest 5 transactions and active subscriptions renewing in the next 7 days."""
    today = timezone.now().date()

    all_txs = list(get_request("transactions/", user_id=user.id) or [])
    all_txs.sort(
        key=lambda t: (str(t.get("date") or ""), int(t.get("id") or 0)),
        reverse=True,
    )
    recent_transactions = [
        {
            "id": t.get("id"),
            "description": t.get("description") or "General",
            "category": t.get("category") or "Uncategorized",
            "amount": float(t.get("amount", 0) or 0),
            "date": str(t.get("date") or "").split("T")[0],
        }
        for t in all_txs[:5]
    ]

    upcoming_renewals = []
    active_subs = get_request("subscriptions/", user_id=user.id, status="active") or []
    for s_row in active_subs:
        try:
            start_dt = _parse_api_date(s_row.get("start_date"))
            end_dt = _parse_api_date(s_row.get("end_date"))
            if not start_dt or (end_dt and end_dt < today):
                continue
            cycle = s_row.get("billing_cycle", "monthly")
            b_day = int(s_row.get("billing_day") or 1)
            next_due = get_first_billing_date(start_dt, cycle, b_day)
            guard = 0
            while next_due < today and guard < 1000:
                next_due = get_next_billing_date(next_due, cycle, b_day)
                guard += 1
            if end_dt and next_due > end_dt:
                continue
            days_until = (next_due - today).days
            if 0 <= days_until <= 7:
                upcoming_renewals.append({
                    "id": s_row.get("id"),
                    "name": s_row.get("name", "Subscription"),
                    "category": s_row.get("category") or "Uncategorized",
                    "amount": float(s_row.get("amount", 0) or 0),
                    "billing_cycle": cycle,
                    "next_due": next_due.isoformat(),
                    "days_until": days_until,
                })
        except Exception:
            continue

    upcoming_renewals.sort(key=lambda r: (r["days_until"], r["name"].lower()))

    return {
        "recent_transactions": recent_transactions,
        "upcoming_renewals": upcoming_renewals[:5],
    }

def dashboard(request):
    # print(request.user)
    if not request.user.is_authenticated:
        return JsonResponse(
            {"error": "Unauthorized"}, status=401
        )

    period = request.GET.get("period", "monthly")

    if request.method == "GET":
        try:
            # Generate subscription payments (side effect to keep data current)
            # Use internal service directly to avoid circular API call
            try:
                from ..services.subscription_service import generate_subscription_payments as generate_subscription_payments_service
                generate_subscription_payments_service(request.user.id)
            except Exception:
                # If internal service fails, continue without generating payments
                # This maintains backward compatibility
                pass

            # Get transactions chart data via API
            transactions = get_transactions_chart_data(request.user, period)

            # Get spending by category via API
            categories = compute_spending_by_category(request.user, period)

            # Get subscriptions data via API
            subscription_params = {"user_id": request.user.id, "status": "active"}
            start, end = get_date_bounds(period)
            if start and end:
                subscription_params["start_date__lte"] = _iso_date(end)  # Started before or during period
                # Handle NULL end_date (ongoing subscriptions) by using OR condition
                # We'll fetch all active subscriptions and filter in Python for simplicity
                # In a production app, you might want to optimize this with raw SQL or better API filtering
                pass
            subscriptions = get_request("subscriptions/", **subscription_params) or []

            # Filter subscriptions to include those active during the period
            # A subscription is active during the period if:
            # 1. It started before or during the period (start_date <= period_end)
            # 2. AND (it has no end_date OR it ends after or during the period (end_date >= period_start))
            if start and end:
                start_iso = _iso_date(start)
                end_iso = _iso_date(end)
                filtered_subscriptions = []
                for sub in subscriptions:
                    sub_start = sub.get("start_date")
                    sub_end = sub.get("end_date")

                    # Check if subscription started before or during period
                    if sub_start and sub_start <= end_iso:
                        # Check if subscription has no end_date (ongoing) or ends after/during period
                        if not sub_end or sub_end >= start_iso:
                            filtered_subscriptions.append(sub)
                subscriptions = filtered_subscriptions

            # Get budgets data (already API-based via local view)
            try:
                from ..services.budgets_service import reset_expired_budgets
                reset_expired_budgets(request.user)
            except Exception:
                pass
            budgets = get_budgets_data(request.user, period)

            # Get income data (roll over any expired recurring paychecks first)
            try:
                rollover_recurring_incomes(request.user)
            except Exception:
                pass
            income = get_income_data(request.user, period)

            comparison, kpis = _compute_period_comparison_and_kpis(
                request.user, period, categories, income
            )
            recent_activity = _get_recent_activity(request.user)

            return JsonResponse({
                "dashboard": {
                    "transactions": transactions,
                    "categories": categories,
                    "subscriptions": subscriptions,
                    "budgets": budgets,
                    "income": income,
                    "comparison": comparison,
                    "kpis": kpis,
                    "recent_activity": recent_activity,
                    "period": {
                        "value": period,
                        "label": get_period_label(period),
                        **get_period_display_dates(period)
                    },
                },
                "user": {
                    "id": request.user.id,
                    "username": request.user.username,
                    "is_authenticated": request.user.is_authenticated
                }
            })
        except Exception as e:
            logger.error(f"Error fetching dashboard: {e}")
            return JsonResponse({"error": "Failed to fetch dashboard"}, status=500)