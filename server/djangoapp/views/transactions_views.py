import json
import logging
from datetime import date
from decimal import Decimal, InvalidOperation

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from ..restapi import get_request, post_request, patch_request, delete_request
from ..services.api_adapters import transaction_from_row
from ..services.date_filter import get_date_bounds

logger = logging.getLogger(__name__)

def _iso_date(dt):
    """Normalize a datetime or date into a plain YYYY-MM-DD string."""
    return dt.date().isoformat() if hasattr(dt, "date") else dt.isoformat()

def get_transactions_data(user, period):
    """Get transaction summary for dashboard."""
    start, end = get_date_bounds(period)

    transaction_params = {"user_id": user.id}

    if start and end:
        transaction_params["date__gte"] = _iso_date(start)
        transaction_params["date__lte"] = _iso_date(end)
    # Get transactions for the period
    transactions = get_request("transactions/", **transaction_params) or []

    total_spent = sum((Decimal(str(t["amount"])) for t in transactions), Decimal('0'))

    return {
        "total_spent": float(total_spent),
        "count": len(transactions),
    }
    
def get_transactions(request):
    if not request.user.is_authenticated:
        return JsonResponse(
            {"error": "Unauthorized"}, status=401
        )
    
    category = request.GET.get("category")

    if request.method != "GET":
        return JsonResponse(
            {"error": "Method Not Allowed"}, status=405
        )

    try:
        params = {"user_id": request.user.id}
        if category:
            params["category"] = category

        rows = get_request("transactions/", **params) or []
        transactions = [transaction_from_row(r) for r in rows]
        transactions.sort(key=lambda t: t.date, reverse=True)

        transactions_data = []
        for transaction in transactions:
            transactions_data.append({
                "id": transaction.id,
                "amount": float(transaction.amount),
                "date": transaction.date.isoformat() if transaction.date else None,
                "description": transaction.description,
                "category": transaction.category
            })

        return JsonResponse({
            "transactions": transactions_data,
            "user": {
                "id": request.user.id,
                "username": request.user.username,
                "is_authenticated": request.user.is_authenticated,
            }
        })
    except Exception as e:
        logger.error(f"Error fetching transactions: {e}")
        return JsonResponse({"error": "Failed to fetch transactions"}, status=500)

@csrf_exempt
def transaction_create(request):
    """Create a new transaction."""
    if not request.user.is_authenticated:
        return JsonResponse(
            {"error": "Unauthorized"}, status=401
        )
    
    if request.method != "POST":
        return JsonResponse(
            {"error": "Method Not Allowed"}, status=405
        )
    
    try:
        data = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse(
            {"error": "Invalid JSON"}, status=400
        )
    
    required_fields = ["amount", "description", "category", "date"]
    for field in required_fields:
        if field not in data:
            return JsonResponse(
                {"error": f"Missing field: {field}"}, status=400
            )

    row = post_request("transactions/", {
        "user_id": request.user.id,
        "amount": str(data["amount"]), # Convert to string for API
        "description": data["description"],
        "category": data["category"],
        "date": data["date"],
    })

    if not row:
        return JsonResponse(
            {"error": "Failed to create transaction."}, status=500
        )

    transaction = transaction_from_row(row)

    return JsonResponse({
        "message": "Transaction created successfully",
        "transaction": {
            "id": transaction.id,
            "category": transaction.category,
            "amount": float(transaction.amount),
            "date": transaction.date.isoformat() if transaction.date else None,
            "description": transaction.description,
        },
        "user": {
            "id": request.user.id,
            "username": request.user.username,
            "is_authetincated": request.user.is_authenticated
        }
    }, status=201)

@csrf_exempt
@require_http_methods(["PATCH"])
def transaction_update(request, transaction_id):
    """Update transaction details."""
    if not request.user.is_authenticated:
        return JsonResponse(
            {"error": "Unauthorized"}, status=401
        )

    try:
        data = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse(
            {"error": "Invalid JSON"}, status=400
        )
    # First verify the transaction belongs to the user
    row = get_request(f"transactions/{transaction_id}")
    if not row or row["user_id"] != request.user.id:
        return JsonResponse(
            {"error": "Transaction not found"}, status=404
        )
    # Prepare update payload (only allow certain fields)
    allowed_fields = ["amount", "description", "category", "date"]
    payload = {}
    for field in allowed_fields:
        if field in data:
            # Convert amount to string for API compatibility
            if field == "amount":
                payload[field] = str(data[field])
            else:
                payload[field] = data[field]

    if not payload:
        return JsonResponse(
            {"error": "No valid fields to update"}, status=400
        )

    updated = patch_request(f"transactions/{transaction_id}", payload)
    if not updated:
        return JsonResponse(
            {"error": "Failed to update transaction"}, status=500
        )

    transaction = transaction_from_row(updated)

    return JsonResponse({
        "message": "Transactions updated successfully",
        "transactions": {
            "id": transaction.id,
            "category": transaction.category,
            "amount": float(transaction.amount),
            "date": transaction.date.isoformat() if transaction.date else None,
            "description": transaction.description,
        },
        "user": {
            "id": request.user.id,
            "username": request.user.username,
            "is_authenticated": request.user.is_authenticated,
        }
    })
    
@csrf_exempt
def transaction_delete(request):
    """Delete transactions."""
    if not request.user.is_authenticated:
        return JsonResponse(
            {"error": "Unauthorized"}, status=401
        )
    
    if request.method != "DELETE":
        return JsonResponse(
            {"error": "Method not allowed"}, status=405
        )
    
    try:
        data = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse(
            {"error": "Invalid JSON"}, status=400
        )
    
    transaction_ids = data.get("ids", [])
    if not transaction_ids:
        return JsonResponse(
            {"error": "No transaction IDs provided"}, status=400
        )
    
    # Verify each transaction belongs to the user before deleting
    for tid in transaction_ids:
        row = get_request(f"transactions/{tid}")
        if not row or row["user_id"] != request.user.id:
            return JsonResponse(
                {"error": f"Transaction {tid} not found or access denied"}, status=404
            )
    # Delete each transaction
    deleted_count = 0
    for tid in transaction_ids:
        result = delete_request(f"transactions/{tid}")
        if result is not None: # Successful deletion
            deleted_count += 1

    return JsonResponse({
        "message": f"Deleted {deleted_count} transaction record(s).",
        "deleted_count": deleted_count,
        "user": {
            "id": request.user.id,
            "username": request.user.username,
            "is_authenticated": request.user.is_authenticated,
        }
    })


@csrf_exempt
def transaction_bulk_create(request):
    """Bulk-create up to 500 validated transactions (e.g. from CSV import)."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Unauthorized"}, status=401)

    if request.method != "POST":
        return JsonResponse({"error": "Method Not Allowed"}, status=405)

    try:
        data = json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)

    items = data.get("transactions")
    if not isinstance(items, list) or len(items) == 0:
        return JsonResponse({"error": "Provide a non-empty 'transactions' list"}, status=400)

    if len(items) > 500:
        return JsonResponse({"error": "Maximum 500 transactions per import batch"}, status=400)

    default_category = (data.get("default_category") or "Other").strip() or "Other"
    created_count = 0
    skipped_count = 0
    errors = []

    for idx, item in enumerate(items, start=1):
        if not isinstance(item, dict):
            skipped_count += 1
            errors.append(f"Row {idx}: invalid object")
            continue

        raw_date = str(item.get("date") or "").strip().split("T")[0]
        try:
            parsed_date = date.fromisoformat(raw_date)
        except ValueError:
            skipped_count += 1
            errors.append(f"Row {idx}: invalid date '{raw_date}'")
            continue

        try:
            amt = Decimal(str(item.get("amount", ""))).quantize(Decimal("0.01"))
            if amt <= 0:
                skipped_count += 1
                errors.append(f"Row {idx}: amount must be positive")
                continue
        except (InvalidOperation, ValueError, TypeError):
            skipped_count += 1
            errors.append(f"Row {idx}: invalid amount '{item.get('amount')}'")
            continue

        desc = str(item.get("description") or "Imported Transaction").strip()[:255] or "Imported Transaction"
        cat = str(item.get("category") or default_category).strip()[:100] or default_category

        created_row = post_request("transactions/", {
            "user_id": request.user.id,
            "amount": str(amt),
            "description": desc,
            "category": cat,
            "date": parsed_date.isoformat(),
        })
        if created_row and not (isinstance(created_row, dict) and "error" in created_row):
            created_count += 1
        else:
            skipped_count += 1
            errors.append(f"Row {idx}: failed to save")

    return JsonResponse({
        "message": f"Imported {created_count} transaction(s).",
        "created_count": created_count,
        "skipped_count": skipped_count,
        "errors": errors[:15],
    }, status=201 if created_count > 0 else 400)


@csrf_exempt
def transaction_bulk_update_category(request):
    """Assign a new category to multiple user-owned transactions at once."""
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Unauthorized"}, status=401)

    if request.method != "PATCH":
        return JsonResponse({"error": "Method Not Allowed"}, status=405)

    try:
        data = json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)

    ids = data.get("ids") or []
    category = (data.get("category") or "").strip()[:100]
    if not isinstance(ids, list) or not ids:
        return JsonResponse({"error": "No transaction IDs provided"}, status=400)
    if not category:
        return JsonResponse({"error": "Category is required"}, status=400)

    for tid in ids:
        row = get_request(f"transactions/{tid}")
        if not row or row.get("user_id") != request.user.id:
            return JsonResponse({"error": f"Transaction {tid} not found or access denied"}, status=404)

    updated_count = 0
    for tid in ids:
        updated = patch_request(f"transactions/{tid}", {"category": category})
        if updated:
            updated_count += 1

    return JsonResponse({
        "message": f"Updated category to '{category}' for {updated_count} transaction(s).",
        "updated_count": updated_count,
        "category": category,
    })
