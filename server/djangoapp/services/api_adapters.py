"""
Converts raw JSON rows returned by the Node database API into typed
objects, so the existing pure business-logic functions (things like
get_subscription_amount_for_period, which do date arithmetic and Decimal
math) can keep working completely unchanged.

This is the seam between "data access over HTTP" and "business logic in
Django" for the gateway architecture: fetch raw rows -> adapt -> compute.
"""
from datetime import date
from decimal import Decimal
from types import SimpleNamespace

from ..restapi import get_request


def _parse_date(value):
    if value is None or value == "":
        return None
    # Handle datetime strings (with or without timezone) by extracting just the date part
    if isinstance(value, str):
        # Split on 'T' to separate date from time, and take just the date part
        date_part = value.split('T')[0]
        return date.fromisoformat(date_part)
    # If it's already a date object, return as-is
    return value


def _parse_decimal(value):
    if value is None or value == "":
        return Decimal("0")
    return Decimal(str(value))


def budget_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        user_id=row["user_id"],
        category=row["category"],
        amount=_parse_decimal(row["amount"]),
        period_start=_parse_date(row["period_start"]),
        period_end=_parse_date(row["period_end"]),
        recurrence=row.get("recurrence"),
        is_active=bool(row["is_active"]),
        is_recurring=bool(row["is_recurring"]),
        is_shared=bool(row["is_shared"]),
    )


def transaction_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        user_id=row["user_id"],
        amount=_parse_decimal(row["amount"]),
        description=row["description"],
        category=row.get("category"),
        date=_parse_date(row["date"]),
    )


def subscription_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        user_id=row["user_id"],
        name=row["name"],
        amount=_parse_decimal(row["amount"]),
        category=row["category"],
        billing_cycle=row["billing_cycle"],
        billing_day=row["billing_day"],
        start_date=_parse_date(row["start_date"]),
        end_date=_parse_date(row.get("end_date")),
        status=row["status"],
        description=row["description"],
        created_at=_parse_date(row.get("created_at")),
        updated_at=_parse_date(row.get("updated_at")),
    )


def subscription_payment_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        subscription_id=row["subscription_id"],
        amount=_parse_decimal(row["amount"]),
        due_date=_parse_date(row["due_date"]),
        is_paid=bool(row["is_paid"]),
        paid_date=_parse_date(row.get("paid_date")),
    )

def income_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        user_id=row["user_id"],
        amount=_parse_decimal(row["amount"]),
        source=row["source"],
        date_received=_parse_date(row["date_received"]),
        period_start=_parse_date(row["period_start"]),
        period_end=_parse_date(row.get("period_end")),
        is_recurring=bool(row.get("is_recurring", False)),
        recurrence=row.get("recurrence"),
    )


def savings_goal_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        user_id=row["user_id"],
        name=row["name"],
        target_amount=_parse_decimal(row["target_amount"]),
        current_amount=_parse_decimal(row.get("current_amount", 0)),
        target_date=_parse_date(row.get("target_date")),
        icon=row.get("icon") or "🎯",
        color=row.get("color") or "#22c55e",
        notes=row.get("notes") or "",
        is_completed=bool(row.get("is_completed", False)),
        created_at=_parse_date(row.get("created_at")),
    )


def shared_budget_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        name=row["name"],
        description=row.get("description", ""),
        total_amount=_parse_decimal(row["total_amount"]),
        category=row.get("category", ""),
        period_start=_parse_date(row["period_start"]),
        period_end=_parse_date(row["period_end"]),
        is_active=bool(row["is_active"]),
        default_split_type=row["default_split_type"],
        created_by=row.get("created_by_id", row.get("created_by")),
    )


def shared_budget_member_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        shared_budget_id=row.get("shared_budget_id", row.get("shared_budget")),
        user_id=row["user_id"],
        role=row["role"],
        contriution_percentage=_parse_decimal(row["contribution_percentage"]),
        joined_at=_parse_date(row.get("joined_at")),
    )


def shared_budget_invite_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        shared_budget_id=row.get("shared_budget_id", row.get("shared_budget")),
        invited_by_id=row.get("invited_by_id", row.get("invited_by")),
        invited_user_id=row.get("invited_user_id", row.get("invited_user")),
        role=row["role"],
        message=row.get("message", ""),
        status=row["status"],
        created_at=_parse_date(row.get("created_at")),
    )


def shared_expense_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        shared_budget_id=row.get("shared_budget_id", row.get("shared_budget")),
        description=row["description"],
        amount=_parse_decimal(row["amount"]),
        paid_by_id=row.get("paid_by_id", row.get("paid_by")),
        date=_parse_date(row["date"]),
        category=row.get("category", ""),
        created_by_id=row.get("created_by_id", row.get("created_by")),
        notes=row.get("notes", ""),
    )


def expense_split_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        shared_expense_id=row.get("shared_expense_id", row.get("shared_expense")),
        user_id=row["user_id"],
        amount_owed=_parse_decimal(row["amount_owed"]),
        is_settled=bool(row["is_settled"]),
        settled_at=_parse_date(row.get("settled_at")),
    )


def settlement_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        shared_budget_id=row.get("shared_budget_id", row.get("shared_budget")),
        payer_id=row.get("payer_id", row.get("payer")),
        receiver_id=row.get("receiver_id", row.get("receiver")),
        amount=_parse_decimal(row["amount"]),
        date=_parse_date(row["date"]),
        notes=row.get("notes", ""),
        created_at=_parse_date(row.get("created_at")),
    )


def shared_budget_notification_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        user_id=row["user_id"],
        from_user_id=row.get("from_user_id", row.get("from_user")),
        notification_type=row["notification_type"],
        shared_budget_id=row.get("shared_budget_id", row.get("shared_budget")),
        message=row["message"],
        is_read=bool(row["is_read"]),
        created_at=_parse_date(row.get("created_at")),
    )


def friendship_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        sender_id=row.get("sender_id", row.get("sender")),
        receiver_id=row.get("receiver_id", row.get("receiver")),
        status=row["status"],
        created_at=_parse_date(row.get("created_at")),
        updated_at=_parse_date(row.get("updated_at")),
    )


def friendship_notification_from_row(row):
    return SimpleNamespace(
        id=row["id"],
        user_id=row["user_id"],
        from_user_id=row.get("from_user_id", row.get("from_user")),
        notification_type=row["notification_type"],
        friendship_id=row.get("friendship_id"),
        message=row["message"],
        is_read=bool(row["is_read"]),
        created_at=_parse_date(row.get("created_at")),
    )


def get_username(user_id):
    """Get username for a user ID."""
    user_row = get_request(f"users/{user_id}")
    return user_row["username"] if user_row else f"user_{user_id}"


def get_user_email(user_id):
    user_row = get_request(f"users/{user_id}")
    return user_row["email"] if user_row else ""


def get_user_first_name(user_id):
    user_row = get_request(f"users/{user_id}")
    return user_row["first_name"] if user_row else ""


def get_user_last_name(user_id):
    user_row = get_request(f"users/{user_id}")
    return user_row["last_name"] if user_row else ""

def get_user_data(user_id):
    user_row = get_request(f"users/{user_id}")
    if user_row:
        return {
            'id': user_row["id"],
            'username': user_row["username"],
            'first_name': user_row["first_name"],
            'last_name': user_row["last_name"],
            'email': user_row["email"],
        }
    else:
        return {
            'id': user_id,
            'username': f'user_{user_id}',
            'first_name': '',
            'last_name': '',
            'email': '',
        }