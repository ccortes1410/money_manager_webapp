from decimal import Decimal
from django.http import JsonResponse
import json
import logging
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from datetime import date, timedelta
from dateutil.relativedelta import relativedelta

from ..restapi import get_request, post_request, patch_request, delete_request
from ..services.date_filter import get_date_bounds
from ..services.api_adapters import income_from_row, transaction_from_row

logger = logging.getLogger(__name__)
VALID_INCOME_RECURRENCES = ("weekly", "biweekly", "monthly", "yearly")


def calculate_next_income_period(period_end, recurrence):
    """Calculate the next (period_start, period_end) pair following period_end."""
    next_start = period_end + timedelta(days=1)
    if recurrence == "weekly":
        next_end = next_start + timedelta(days=6)
    elif recurrence == "biweekly":
        next_end = next_start + timedelta(days=13)
    elif recurrence == "yearly":
        next_end = next_start + relativedelta(years=1) - timedelta(days=1)
    else:
        # Default to monthly
        next_end = next_start + relativedelta(months=1) - timedelta(days=1)
    return next_start, next_end


def rollover_recurring_incomes(user, today=None):
    """
    Auto-generate successor income records for recurring incomes whose period_end
    has passed, handing off is_recurring=True to the current active cycle.
    """
    if today is None:
        today = date.today()

    rows = get_request("incomes/", user_id=user.id) or []
    all_incomes = [income_from_row(r) for r in rows]

    existing_ranges_by_source = {}
    for inc in all_incomes:
        if inc.period_start and inc.period_end:
            src_key = (inc.source or "").strip().lower()
            existing_ranges_by_source.setdefault(src_key, []).append(
                (inc.period_start, inc.period_end)
            )

    created = []
    for inc in all_incomes:
        if not inc.is_recurring or not inc.period_end or inc.period_end >= today:
            continue

        rec = inc.recurrence if inc.recurrence in VALID_INCOME_RECURRENCES else "monthly"
        src_key = (inc.source or "").strip().lower()
        next_start, next_end = calculate_next_income_period(inc.period_end, rec)
        guard = 0
        rolled_any = False

        while next_start <= today and guard < 120:
            guard += 1
            is_current_cycle = next_end >= today
            already_covered = any(
                s <= next_end and e >= next_start
                for (s, e) in existing_ranges_by_source.get(src_key, [])
            )

            if not already_covered:
                new_row = post_request("incomes/", {
                    "user_id": inc.user_id,
                    "amount": str(inc.amount),
                    "source": inc.source,
                    "date_received": next_start.isoformat(),
                    "period_start": next_start.isoformat(),
                    "period_end": next_end.isoformat(),
                    "is_recurring": is_current_cycle,
                    "recurrence": rec,
                })
                if new_row and not (isinstance(new_row, dict) and "error" in new_row):
                    existing_ranges_by_source.setdefault(src_key, []).append(
                        (next_start, next_end)
                    )
                    created.append(income_from_row(new_row))
                    rolled_any = True
            else:
                rolled_any = True

            if is_current_cycle:
                break
            next_start, next_end = calculate_next_income_period(next_end, rec)

        if rolled_any:
            patch_request(f"incomes/{inc.id}/", {"is_recurring": False})

    return created

def _iso_date(dt):
    """Normalize a datetime or date into a plain YYYY-MM-DD string."""
    return dt.date().isoformat() if hasattr(dt, "date") else dt.isoformat()


def _parse_row_date(val):
    """Parse a date/datetime/ISO string into a Python date, or None."""
    if not val:
        return None
    if hasattr(val, "date"):
        return val.date()
    if isinstance(val, date):
        return val
    try:
        return date.fromisoformat(str(val).split("T", 1)[0])
    except ValueError:
        return None


def get_income_data(user, period):
    """
    Get income vs spending and true remaining balance for the Dashboard.
    - Resolves the active income cycle for 'daily', 'weekly', and 'monthly'
      (trimmed past any overlapping prior paycheck's period_end so boundary
      transactions from the previous cycle are not subtracted twice).
    - Carries forward net surplus/deficit from prior cycles (`carryover`) so
      `remaining` always matches the user's true account balance and `/income`.
    - For 'yearly', uses Jan 1 - Dec 31 of the current year (plus prior-year carry-over).
    - For 'total', uses all-time incomes minus all-time expenses.
    """
    from django.utils import timezone as dj_tz

    today = dj_tz.now().date()
    all_rows = get_request("incomes/", user_id=user.id) or []
    all_incomes = [income_from_row(r) for r in all_rows]

    all_transactions = get_request("transactions/", user_id=user.id) or []
    all_paid_subs = [
        p for p in (get_request("subscription-payments/", user_id=user.id) or [])
        if p.get("is_paid", True)
    ]

    def _inc_effective_start(inc):
        return inc.period_start or inc.date_received

    if period == "total":
        raw_cycle_start = None
        expense_cycle_start = None
        effective_end = None
        matched_incomes = list(all_incomes)
        prior_incomes = []
        cycle_label = "All Time"
    elif period == "yearly":
        raw_cycle_start = date(today.year, 1, 1)
        expense_cycle_start = raw_cycle_start
        effective_end = date(today.year, 12, 31)
        matched_incomes = [
            inc for inc in all_incomes
            if _inc_effective_start(inc) and raw_cycle_start <= _inc_effective_start(inc) <= effective_end
        ]
        matched_ids = {inc.id for inc in matched_incomes}
        prior_incomes = [
            inc for inc in all_incomes
            if inc.id not in matched_ids
            and _inc_effective_start(inc)
            and _inc_effective_start(inc) < raw_cycle_start
        ]
        cycle_label = str(today.year)
    else:
        covering_today = [
            inc for inc in all_incomes
            if inc.period_start
            and inc.period_start <= today <= (inc.period_end or inc.period_start)
        ]
        if covering_today:
            raw_cycle_start = min(inc.period_start for inc in covering_today)
            cycle_end = max((inc.period_end or inc.period_start) for inc in covering_today)
            effective_end = max(cycle_end, today)
            covering_ids = {inc.id for inc in covering_today}
            matched_incomes = [
                inc for inc in all_incomes
                if inc.id in covering_ids
                or (
                    _inc_effective_start(inc)
                    and raw_cycle_start <= _inc_effective_start(inc) <= effective_end
                )
            ]
        else:
            raw_cycle_start = date(today.year, today.month, 1)
            if today.month == 12:
                cycle_end = date(today.year + 1, 1, 1) - timedelta(days=1)
            else:
                cycle_end = date(today.year, today.month + 1, 1) - timedelta(days=1)
            effective_end = max(cycle_end, today)
            matched_incomes = [
                inc for inc in all_incomes
                if _inc_effective_start(inc)
                and raw_cycle_start <= _inc_effective_start(inc) <= effective_end
            ]

            if not matched_incomes:
                recent_in_month = [
                    inc for inc in all_incomes
                    if inc.period_start and inc.period_end and raw_cycle_start <= inc.period_end <= cycle_end
                ]
                if recent_in_month:
                    latest_inc = max(recent_in_month, key=lambda i: i.period_end)
                    raw_cycle_start = latest_inc.period_start
                    cycle_end = latest_inc.period_end
                    effective_end = max(cycle_end, today)
                    matched_incomes = [
                        inc for inc in all_incomes
                        if inc.id == latest_inc.id
                        or (
                            _inc_effective_start(inc)
                            and raw_cycle_start <= _inc_effective_start(inc) <= effective_end
                        )
                    ]

        matched_ids = {inc.id for inc in matched_incomes}

        # Any earlier income strictly before raw_cycle_start contributes to prior carry-over
        prior_incomes = [
            inc for inc in all_incomes
            if inc.id not in matched_ids
            and (
                not _inc_effective_start(inc)
                or _inc_effective_start(inc) < raw_cycle_start
            )
        ]

        # If a prior income's period_end overlaps raw_cycle_start (e.g. Nov 1-30 followed by
        # Nov 28-Dec 31 or Oct 30-Nov 30 followed by Nov 30-Dec 30), keep expenses through that
        # prior period_end attached to the prior cycle so they aren't subtracted from the new cycle.
        expense_cycle_start = raw_cycle_start
        overlapping_prior_ends = [
            inc.period_end
            for inc in prior_incomes
            if inc.period_start
            and inc.period_end
            and inc.period_start < raw_cycle_start
            and raw_cycle_start <= inc.period_end < effective_end
        ]
        if overlapping_prior_ends:
            trimmed_start = max(overlapping_prior_ends) + timedelta(days=1)
            if trimmed_start <= effective_end:
                expense_cycle_start = trimmed_start

        if covering_today or matched_incomes:
            cycle_label = f"{expense_cycle_start.strftime('%b %d')} – {cycle_end.strftime('%b %d')}"
        else:
            cycle_label = today.strftime("%B %Y")

    if expense_cycle_start and effective_end:
        cycle_txs = []
        prior_txs = []
        for t in all_transactions:
            d = _parse_row_date(t.get("date"))
            if d is None or (expense_cycle_start <= d <= effective_end):
                if d is not None:
                    cycle_txs.append(t)
            elif d < expense_cycle_start:
                prior_txs.append(t)

        cycle_subs = []
        prior_subs = []
        for p in all_paid_subs:
            d = _parse_row_date(p.get("due_date"))
            if d is not None and expense_cycle_start <= d <= effective_end:
                cycle_subs.append(p)
            elif d is not None and d < expense_cycle_start:
                prior_subs.append(p)
    else:
        cycle_txs = all_transactions
        prior_txs = []
        cycle_subs = all_paid_subs
        prior_subs = []

    total_income = sum((Decimal(str(inc.amount or 0)) for inc in matched_incomes), Decimal('0'))
    transaction_spending = sum((Decimal(str(t.get("amount", 0))) for t in cycle_txs), Decimal('0'))
    subscription_spending = sum((Decimal(str(p.get("amount", 0))) for p in cycle_subs), Decimal('0'))
    total_spent = transaction_spending + subscription_spending

    prior_income_total = sum((Decimal(str(inc.amount or 0)) for inc in prior_incomes), Decimal('0'))
    prior_tx_spending = sum((Decimal(str(t.get("amount", 0))) for t in prior_txs), Decimal('0'))
    prior_sub_spending = sum((Decimal(str(p.get("amount", 0))) for p in prior_subs), Decimal('0'))
    carryover = prior_income_total - (prior_tx_spending + prior_sub_spending)

    cycle_net = total_income - total_spent
    available_funds = total_income + carryover
    remaining = available_funds - total_spent
    pct_base = available_funds if available_funds > 0 else total_income

    return {
        "total_income": float(total_income),
        "carryover": float(carryover),
        "available_funds": float(available_funds),
        "total_spent": float(total_spent),
        "cycle_net": float(cycle_net),
        "remaining": float(remaining),
        "percent_remaining": float(round((remaining / pct_base) * 100, 1)) if pct_base > 0 else 0,
        "is_negative": remaining < 0,
        "cycle_label": cycle_label,
        "cycle_start": expense_cycle_start.isoformat() if expense_cycle_start else None,
        "cycle_end": effective_end.isoformat() if effective_end else None,
    }


def get_incomes(request):
    # Get all income records with summary
    if not request.user.is_authenticated:
        return JsonResponse(
            {"error": "Unauthorized"}, status=401
        )

    if request.method != "GET":
        return JsonResponse(
            {"error": "Method Not Allowed"}, status=405
        )

    try:
        try:
            from ..services.subscription_service import generate_subscription_payments
            generate_subscription_payments(request.user.id)
        except Exception:
            pass

        try:
            rollover_recurring_incomes(request.user)
        except Exception as roll_err:
            logger.warning(f"Recurring income rollover warning: {roll_err}")

        rows = get_request("incomes/", user_id=request.user.id) or []
        incomes = [income_from_row(r) for r in rows]
        incomes.sort(key=lambda i: i.date_received or date.min, reverse=True)

        # Get all transactions and paid subscription payments for the user (for summary calculation)
        transactions_rows = get_request("transactions/", user_id=request.user.id) or []
        subscription_payment_rows = [
            p for p in (get_request("subscription-payments/", user_id=request.user.id) or [])
            if p.get("is_paid", True)
        ]

        # Calculate summary (all time)
        total_income = sum((Decimal(str(i.amount)) for i in incomes), Decimal('0'))
        total_transaction_spent = sum((Decimal(str(t["amount"])) for t in transactions_rows), Decimal('0'))
        total_subscription_spent = sum((Decimal(str(p["amount"])) for p in subscription_payment_rows), Decimal('0'))
        total_spent = total_transaction_spent + total_subscription_spent
        remaining = total_income - total_spent
        percent_remaining = float(round((remaining / total_income) * 100, 1)) if total_income > 0 else 0.0
        is_negative = remaining < 0

        # Current calendar month breakdown
        today = date.today()
        month_start = date(today.year, today.month, 1)
        if today.month == 12:
            month_end = date(today.year + 1, 1, 1) - timedelta(days=1)
        else:
            month_end = date(today.year, today.month + 1, 1) - timedelta(days=1)
        m_start_iso = month_start.isoformat()
        m_end_iso = month_end.isoformat()

        month_income = sum(
            (
                Decimal(str(i.amount))
                for i in incomes
                if i.period_start and i.period_end and i.period_start <= month_end and i.period_end >= month_start
            ),
            Decimal('0'),
        )
        month_tx_spent = sum(
            (
                Decimal(str(t["amount"]))
                for t in transactions_rows
                if m_start_iso <= str(t.get("date") or "").split("T")[0] <= m_end_iso
            ),
            Decimal('0'),
        )
        month_sub_spent = sum(
            (
                Decimal(str(p["amount"]))
                for p in subscription_payment_rows
                if m_start_iso <= str(p.get("due_date") or "").split("T")[0] <= m_end_iso
            ),
            Decimal('0'),
        )
        month_spent = month_tx_spent + month_sub_spent
        month_remaining = month_income - month_spent
        month_pct_rem = round((month_remaining / month_income) * 100, 1) if month_income > 0 else 0

        summary = {
            "total_income": float(total_income),
            "total_spent": float(total_spent),
            "transaction_spent": float(total_transaction_spent),
            "subscription_spent": float(total_subscription_spent),
            "remaining": float(remaining),
            "percent_remaining": percent_remaining,
            "is_negative": is_negative,
            "this_month": {
                "income": float(month_income),
                "spent": float(month_spent),
                "transaction_spent": float(month_tx_spent),
                "subscription_spent": float(month_sub_spent),
                "remaining": float(month_remaining),
                "percent_remaining": float(month_pct_rem),
                "is_negative": month_remaining < 0,
            },
        }

        # Calculate income by source (all time)
        by_source_dict = {}
        for inc in incomes:
            source = inc.source
            amount = Decimal(str(inc.amount))
            by_source_dict[source] = by_source_dict.get(source, Decimal('0')) + amount
        by_source = [{"source": source, "total": float(total)} for source, total in by_source_dict.items()]
        by_source.sort(key=lambda x: x["total"], reverse=True)

        incomes_data = []
        for inc in incomes:
            incomes_data.append({
                "id": inc.id,
                "amount": float(inc.amount),
                "source": inc.source,
                "date_received": inc.date_received.isoformat() if hasattr(inc.date_received, "isoformat") else inc.date_received,
                "period_start": inc.period_start.isoformat() if hasattr(inc.period_start, "isoformat") else inc.period_start,
                "period_end": inc.period_end.isoformat() if hasattr(inc.period_end, "isoformat") else (inc.period_end or None),
                "is_recurring": bool(inc.is_recurring),
                "recurrence": inc.recurrence,
            })

        return JsonResponse({
            "incomes": incomes_data,
            "summary": summary,
            "by_source": by_source,
            "count": len(incomes_data),
            "user": {
                "id": request.user.id,
                "username": request.user.username,
                "is_authenticated": request.user.is_authenticated
            }
        })
    except Exception as e:
        logger.error(f"Error fetching income: {e}")
        return JsonResponse({"error": "Failed to fetch income"}, status=500)

    
def get_income(request, income_id):
    """Get a single income record with details."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Unauthorized"}, status=401)

    if request.method != 'GET':
        return JsonResponse({"error": "Method Not Allowed"}, status=405)

    try:
        # Get income record via API
        row = get_request(f"incomes/{income_id}/")
        if not row or row["user_id"] != request.user.id:
            return JsonResponse(
                {"error": "Income not found"}, status=404
            )

        income = income_from_row(row)

        # Get transactions within this income's period via API
        transaction_params = {
            "user_id": request.user.id,
            "date__gte": _iso_date(income.period_start),
            "date__lte": _iso_date(income.period_end)
        }
        transactions_rows = get_request("transactions/", **transaction_params) or []
        transactions = [transaction_from_row(tx) for tx in transactions_rows]
        transactions_data = [
            {
                "id": tx.id,
                "amount": float(tx.amount) if tx.amount else 0,
                "description": tx.description,
                "category": tx.category,
                "date": tx.date.isoformat() if tx.date else None,
                "type": "transaction",
            }
            for tx in transactions
        ]

        # Get subscriptions that apply to this period via API
        subscription_params = {
            "user_id": request.user.id,
            "start_date__lte": _iso_date(income.period_end),
        }
        # For end_date: either null or >= period_start
        # We'll get all active subscriptions and filter in Python for simplicity
        # Alternatively, we could do two calls: one with end_date__isnull=true and one with end_date_gte=period_start
        # But let's get all and filter
        subscription_rows = get_request("subscriptions/", user_id=request.user.id, status="active") or []
        filtered_subscriptions = []
        for sub in subscription_rows:
            start_date = sub["start_date"]
            end_date = sub["end_date"]
            if start_date and start_date <= income.period_end.isoformat():
                if end_date is None or end_date >= income.period_start.isoformat():
                    filtered_subscriptions.append(sub)

        subscriptions_data = [
            {
                "id": sub["id"],
                "name": sub["name"],
                "amount": float(sub["amount"]) if sub["amount"] else 0,
                "category": sub["category"],
                "billing_cycle": sub["billing_cycle"],
                "type": "subscription",
            }
            for sub in filtered_subscriptions
        ]

        # Compute income period details from the income row and spending data
        payment_rows = [
            p for p in (get_request(
                "subscription-payments/",
                user_id=request.user.id,
                due_date__gte=_iso_date(income.period_start),
                due_date__lte=_iso_date(income.period_end),
            ) or [])
            if p.get("is_paid", True)
        ]
        transaction_spent = float(sum((t.amount or Decimal('0')) for t in transactions))
        subscription_spent = float(sum(Decimal(str(p.get("amount", 0))) for p in payment_rows))
        total_spent_in_period = transaction_spent + subscription_spent
        period_days = (income.period_end - income.period_start).days + 1 if income.period_end and income.period_start else 0

        income_details = {
            "id": income.id,
            "amount": float(income.amount or 0),
            "source": income.source,
            "date_received": income.date_received.isoformat() if income.date_received else None,
            "period_start": income.period_start.isoformat() if income.period_start else None,
            "period_end": income.period_end.isoformat() if income.period_end else None,
            "period_days": period_days,
            "daily_rate": float(income.amount or 0) / max(1, period_days) if period_days else 0,
            "spent_in_period": total_spent_in_period,
            "transaction_spent": transaction_spent,
            "subscription_spent": subscription_spent,
            "remaining_in_period": float(income.amount or 0) - total_spent_in_period,
        }

        income_details["transactions"] = transactions_data
        income_details["subscriptions"] = subscriptions_data

        return JsonResponse({
            "income": income_details,
            "user": {
                "id": request.user.id,
                "username": request.user.username,
                "is_authenticated": request.user.is_authenticated
            }
        })

    except Exception as e:
        logger.error(f"Error fetching income: {e}")
        return JsonResponse(
            {"error": "Failed to fetch income"}, status=500
        )

def get_income_summary(request):
    """Get income summary only (for dashboard)."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Unauthorized"}, status=401)
    
    if request.method != 'GET':
        return JsonResponse({"error": "Method Not Allowed"}, status=405)
    
    try:
        summary = get_request("incomes/summary/", user_id=request.user.id) or []
        by_source = get_request("incomes/by-source/", user_id=request.user.id) or []

        current_year = date.today().year
        monthly = get_request(f"incomes/monthly/?year={current_year}", user_id=request.user.id)

        return JsonResponse({
            "summary": summary,
            "by_source": by_source,
            "monthly": monthly,
            "user": {
                "id": request.user.id,
                "username": request.user.username,
                "is_authenticated": request.user.is_authenticated
            }
        })
    except Exception as e:
        return JsonResponse({"error": str(e)}, status=400)


@csrf_exempt
def income_create(request):
    """Create a new income record."""
    if not request.user.is_authenticated:
        return JsonResponse({
            "error": "Unauthorized"
        }, status=401)
    
    if request.method != 'POST':
        return JsonResponse({"error": "Method Not Allowed"}, status=405)
    
    try:
        data = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)
    
    required_fields = ["amount", "source", "date_received", "period_start", "period_end"]
    for field in required_fields:
        if field not in data:
            return JsonResponse({"error": f"Missing field: {field}"}, status=400)
        
    if data["period_end"] < data["period_start"]:
        return JsonResponse({"error": "Period end cannot be before period start"}, status=400)

    is_recurring = bool(data.get("is_recurring", False))
    recurrence = (data.get("recurrence") or "").strip().lower() or None
    if is_recurring and recurrence not in VALID_INCOME_RECURRENCES:
        recurrence = "monthly"
    elif not is_recurring and recurrence not in VALID_INCOME_RECURRENCES:
        recurrence = None

    # Create via API
    row = post_request("incomes/", {
        "user_id": request.user.id,
        "amount": str(data["amount"]),
        "source": data["source"],
        "date_received": data["date_received"],
        "period_start": data["period_start"],
        "period_end": data["period_end"],
        "is_recurring": is_recurring,
        "recurrence": recurrence,
    })

    if not row:
        return JsonResponse(
            {"error": "Failed to create income"}, status=500
        )

    return JsonResponse({
        "message": "Income created successfully",
        "income": {
            "id": row["id"],
            "amount": float(row["amount"]),
            "source": row["source"],
            "is_recurring": bool(row.get("is_recurring", is_recurring)),
            "recurrence": row.get("recurrence", recurrence),
        },
    }, status=201)


@csrf_exempt
def income_update(request, income_id):
    """Update an income record."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Unauthorized"}, status=401)
    
    if request.method != "PATCH":
        return JsonResponse({"error": "Method Not Allowed"}, status=405)
    
    try:
        # Verify ownership first
        income_row = get_request(f"incomes/{income_id}/")
        if not income_row or income_row["user_id"] != request.user.id:
            return JsonResponse(
                {"error": "Income not found"}, status=404
            )

        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return JsonResponse(
                {"error": "Invalid JSON"}, status=400
            )
        

        allowed_fields = [
            "amount", "source", "date_received", "period_start", "period_end",
            "is_recurring", "recurrence",
        ]
        payload = {}
        for field in allowed_fields:
            if field in data:
                if field == "amount":
                    payload[field] = str(data[field])
                elif field == "is_recurring":
                    payload[field] = bool(data[field])
                elif field == "recurrence":
                    rec_val = (data.get("recurrence") or "").strip().lower()
                    payload[field] = rec_val if rec_val in VALID_INCOME_RECURRENCES else None
                else:
                    payload[field] = data[field]
        if payload.get("is_recurring") and not (payload.get("recurrence") or income_row.get("recurrence")):
            payload["recurrence"] = "monthly"

        if not payload:
            return JsonResponse(
                {"error": "No valid fields to update"}, status=400
            )

        if "period_end" in payload and "period_start" in payload:
            if payload["period_end"] < payload["period_start"]:
                return JsonResponse(
                    {"error": "Period end cannot be before period start"}, status=400
                )
        elif "period_end" in payload:
            if payload["period_end"] < income_row["period_start"]:
                return JsonResponse(
                    {"error": "Period end cannot be before period start"}, status=400
                )
        elif "period_start" in payload:
            if income_row["period_end"] < payload["period_start"]:
                return JsonResponse(
                    {"error": "Period end cannot be before period start"}, status=400
                )

        # Update via API
        updated = patch_request(f"incomes/{income_id}/", payload)
        if not updated:
            return JsonResponse(
                {"error": "Failed to update income"}, status=500
            )

        return JsonResponse({
            "message": "Income updated successfully",
            "income": updated,
            "user": {
                "id": request.user.id,
                "username": request.user.username,
                "is_authenticated": request.user.is_authenticated,
            }
        })
    except Exception as e:
        logger.error(f"Error updating income: {e}")
        return JsonResponse(
            {"error": str(e)}, status=400
        )


@csrf_exempt
def income_delete(request):
    """Delete one or more income records."""
    if not request.user.is_authenticated:
        return JsonResponse({
            "error": "Unauthorized"
        }, status=401)
    
    if request.method != 'DELETE':
        return JsonResponse({"error": "Method Not Allowed"}, status=405)
    
    try:
        data = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)
    
    income_ids = data.get("income_ids", [])
    if not income_ids:
        return JsonResponse({"error": "No ncome IDs provided"})
    
    # Verify each income belongs to the user before deleting
    for iid in income_ids:
        row = get_request(f"incomes/{iid}/")
        if not row or row["user_id"] != request.user.id:
            return JsonResponse(
                {"error": f"Income {iid} not found or access denied"}, status=404
            )

    # Delete each income
    deleted_count = 0
    for iid in income_ids:
        result = delete_request(f"incomes/{iid}/")
        if result is not None:
            deleted_count += 1

    return JsonResponse({
        "message": f"Deleted {deleted_count} income record(s).",
        "deleted_count": deleted_count,
        "user": {
            "id": request.user.id,
            "username": request.user.username,
            "is_authenticated": request.user.is_authenticated
        }
    })


@csrf_exempt
def income_toggle_recurring(request, income_id):
    """PATCH toggle recurring status of an income record."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Unauthorized"}, status=401)
    if request.method != "PATCH":
        return JsonResponse({"error": "Method Not Allowed"}, status=405)

    income_row = get_request(f"incomes/{income_id}/")
    if not income_row or income_row.get("user_id") != request.user.id:
        return JsonResponse({"error": "Income not found"}, status=404)

    try:
        data = json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        data = {}

    next_recurring = bool(data.get("is_recurring", not bool(income_row.get("is_recurring", False))))
    rec = (data.get("recurrence") or income_row.get("recurrence") or "monthly").strip().lower()
    if rec not in VALID_INCOME_RECURRENCES:
        rec = "monthly"

    updated = patch_request(f"incomes/{income_id}/", {
        "is_recurring": next_recurring,
        "recurrence": rec if next_recurring else income_row.get("recurrence"),
    })
    if not updated:
        return JsonResponse({"error": "Failed to toggle recurring income"}, status=500)

    return JsonResponse({
        "message": "Income recurring status updated",
        "income": updated,
    })