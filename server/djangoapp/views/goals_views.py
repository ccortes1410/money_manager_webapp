import json
import logging
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt

from ..restapi import get_request, post_request, patch_request, delete_request
from ..services.api_adapters import savings_goal_from_row

logger = logging.getLogger(__name__)


def _serialize_goal(goal, today=None):
    if today is None:
        today = date.today()

    target = float(goal.target_amount or 0)
    current = float(goal.current_amount or 0)
    remaining = max(0.0, round(target - current, 2))
    progress_percent = round(min(100.0, (current / target) * 100), 1) if target > 0 else 0.0
    is_completed = bool(goal.is_completed or (target > 0 and current >= target))

    days_left = None
    monthly_needed = None
    if goal.target_date:
        days_left = (goal.target_date - today).days
        if remaining > 0 and days_left > 0:
            months_left = max(1.0, days_left / 30.4375)
            monthly_needed = round(remaining / months_left, 2)

    return {
        "id": goal.id,
        "name": goal.name,
        "target_amount": target,
        "current_amount": current,
        "remaining_amount": remaining,
        "progress_percent": progress_percent,
        "target_date": goal.target_date.isoformat() if goal.target_date else None,
        "days_left": days_left,
        "monthly_needed": monthly_needed,
        "icon": goal.icon or "🎯",
        "color": goal.color or "#22c55e",
        "notes": goal.notes or "",
        "is_completed": is_completed,
        "created_at": goal.created_at.isoformat() if goal.created_at else None,
    }


def get_goals(request):
    """GET all savings goals and overall progress summary for the logged-in user."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Unauthorized"}, status=401)
    if request.method != "GET":
        return JsonResponse({"error": "Method Not Allowed"}, status=405)

    try:
        rows = get_request("savings-goals/", user_id=request.user.id) or []
        goals = [savings_goal_from_row(r) for r in rows]
        today = date.today()
        serialized = [_serialize_goal(g, today=today) for g in goals]
        serialized.sort(
            key=lambda g: (
                1 if g["is_completed"] else 0,
                g["target_date"] or "9999-12-31",
                -g["id"],
            )
        )

        total_saved = round(sum(g["current_amount"] for g in serialized), 2)
        total_target = round(sum(g["target_amount"] for g in serialized), 2)
        overall_percent = (
            round(min(100.0, (total_saved / total_target) * 100), 1)
            if total_target > 0
            else 0.0
        )
        completed_count = sum(1 for g in serialized if g["is_completed"])
        active_count = len(serialized) - completed_count

        return JsonResponse({
            "goals": serialized,
            "summary": {
                "total_saved": total_saved,
                "total_target": total_target,
                "overall_percent": overall_percent,
                "active_count": active_count,
                "completed_count": completed_count,
            },
        })
    except Exception as e:
        logger.error(f"Error fetching savings goals: {e}")
        return JsonResponse({"error": "Failed to fetch savings goals"}, status=500)


@csrf_exempt
def goal_create(request):
    """POST create a new savings goal."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Unauthorized"}, status=401)
    if request.method != "POST":
        return JsonResponse({"error": "Method Not Allowed"}, status=405)

    try:
        data = json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)

    name = (data.get("name") or "").strip()[:120]
    if not name:
        return JsonResponse({"error": "Goal name is required"}, status=400)

    try:
        target_amt = Decimal(str(data.get("target_amount", ""))).quantize(Decimal("0.01"))
        if target_amt <= 0:
            return JsonResponse({"error": "Target amount must be positive"}, status=400)
        current_amt = Decimal(str(data.get("current_amount", 0) or 0)).quantize(Decimal("0.01"))
        if current_amt < 0:
            return JsonResponse({"error": "Current amount cannot be negative"}, status=400)
    except (InvalidOperation, ValueError, TypeError):
        return JsonResponse({"error": "Invalid amount"}, status=400)

    target_date_raw = (data.get("target_date") or "").strip() or None
    if target_date_raw:
        try:
            date.fromisoformat(target_date_raw)
        except ValueError:
            return JsonResponse({"error": "Invalid target_date format (expected YYYY-MM-DD)"}, status=400)

    is_completed = current_amt >= target_amt
    row = post_request("savings-goals/", {
        "user_id": request.user.id,
        "name": name,
        "target_amount": str(target_amt),
        "current_amount": str(current_amt),
        "target_date": target_date_raw,
        "icon": (data.get("icon") or "🎯").strip()[:16] or "🎯",
        "color": (data.get("color") or "#22c55e").strip()[:20] or "#22c55e",
        "notes": (data.get("notes") or "").strip()[:255],
        "is_completed": is_completed,
        "created_at": datetime.now().isoformat(),
    })

    if not row or (isinstance(row, dict) and "error" in row):
        return JsonResponse({"error": "Failed to create savings goal"}, status=500)

    goal = savings_goal_from_row(row)
    return JsonResponse({
        "message": "Savings goal created",
        "goal": _serialize_goal(goal),
    }, status=201)


@csrf_exempt
def goal_update(request, goal_id):
    """PATCH update savings goal details."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Unauthorized"}, status=401)
    if request.method != "PATCH":
        return JsonResponse({"error": "Method Not Allowed"}, status=405)

    existing = get_request(f"savings-goals/{goal_id}")
    if not existing or existing.get("user_id") != request.user.id:
        return JsonResponse({"error": "Savings goal not found"}, status=404)

    try:
        data = json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)

    payload = {}
    if "name" in data:
        clean_name = (data.get("name") or "").strip()[:120]
        if not clean_name:
            return JsonResponse({"error": "Goal name cannot be empty"}, status=400)
        payload["name"] = clean_name

    target_amt = Decimal(str(existing["target_amount"]))
    current_amt = Decimal(str(existing.get("current_amount", 0)))

    try:
        if "target_amount" in data:
            target_amt = Decimal(str(data["target_amount"])).quantize(Decimal("0.01"))
            if target_amt <= 0:
                return JsonResponse({"error": "Target amount must be positive"}, status=400)
            payload["target_amount"] = str(target_amt)
        if "current_amount" in data:
            current_amt = Decimal(str(data["current_amount"] or 0)).quantize(Decimal("0.01"))
            if current_amt < 0:
                return JsonResponse({"error": "Current amount cannot be negative"}, status=400)
            payload["current_amount"] = str(current_amt)
    except (InvalidOperation, ValueError, TypeError):
        return JsonResponse({"error": "Invalid amount"}, status=400)

    if "target_date" in data:
        td = (data.get("target_date") or "").strip() or None
        if td:
            try:
                date.fromisoformat(td)
            except ValueError:
                return JsonResponse({"error": "Invalid target_date"}, status=400)
        payload["target_date"] = td

    for str_field, max_len in [("icon", 16), ("color", 20), ("notes", 255)]:
        if str_field in data:
            payload[str_field] = str(data.get(str_field) or "").strip()[:max_len]

    if "is_completed" in data:
        payload["is_completed"] = bool(data["is_completed"])
    elif "target_amount" in payload or "current_amount" in payload:
        payload["is_completed"] = current_amt >= target_amt

    if not payload:
        return JsonResponse({"error": "No fields to update"}, status=400)

    updated = patch_request(f"savings-goals/{goal_id}", payload)
    if not updated:
        return JsonResponse({"error": "Failed to update goal"}, status=500)

    return JsonResponse({
        "message": "Savings goal updated",
        "goal": _serialize_goal(savings_goal_from_row(updated)),
    })


@csrf_exempt
def goal_contribute(request, goal_id):
    """POST add or withdraw funds from a savings goal."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Unauthorized"}, status=401)
    if request.method != "POST":
        return JsonResponse({"error": "Method Not Allowed"}, status=405)

    existing = get_request(f"savings-goals/{goal_id}")
    if not existing or existing.get("user_id") != request.user.id:
        return JsonResponse({"error": "Savings goal not found"}, status=404)

    try:
        data = json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)

    action = (data.get("action") or "add").lower()
    if action not in ("add", "withdraw"):
        return JsonResponse({"error": "action must be 'add' or 'withdraw'"}, status=400)

    try:
        delta = Decimal(str(data.get("amount", ""))).quantize(Decimal("0.01"))
        if delta <= 0:
            return JsonResponse({"error": "Contribution amount must be positive"}, status=400)
    except (InvalidOperation, ValueError, TypeError):
        return JsonResponse({"error": "Invalid amount"}, status=400)

    current_amt = Decimal(str(existing.get("current_amount", 0)))
    target_amt = Decimal(str(existing["target_amount"]))

    if action == "add":
        next_amt = current_amt + delta
    else:
        next_amt = max(Decimal("0.00"), current_amt - delta)

    is_completed = next_amt >= target_amt
    updated = patch_request(f"savings-goals/{goal_id}", {
        "current_amount": str(next_amt),
        "is_completed": is_completed,
    })
    if not updated:
        return JsonResponse({"error": "Failed to update goal balance"}, status=500)

    return JsonResponse({
        "message": "Contribution recorded" if action == "add" else "Withdrawal recorded",
        "goal": _serialize_goal(savings_goal_from_row(updated)),
    })


@csrf_exempt
def goal_delete(request, goal_id):
    """DELETE a savings goal."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Unauthorized"}, status=401)
    if request.method != "DELETE":
        return JsonResponse({"error": "Method Not Allowed"}, status=405)

    existing = get_request(f"savings-goals/{goal_id}")
    if not existing or existing.get("user_id") != request.user.id:
        return JsonResponse({"error": "Savings goal not found"}, status=404)

    result = delete_request(f"savings-goals/{goal_id}")
    if result is None:
        return JsonResponse({"error": "Failed to delete savings goal"}, status=500)

    return JsonResponse({"message": "Savings goal deleted"})
