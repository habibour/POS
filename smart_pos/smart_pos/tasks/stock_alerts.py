"""
tasks/stock_alerts.py
---------------------
Daily scheduled task that fires low-stock notifications.

Registered in hooks.py under scheduler_events["daily"].
Frappe's scheduler (Celery beat equivalent) calls this every 24 h.

Design:
- Handles both regular items (stock_qty on POS Item) and variant items
  (stock_qty distributed across POS Item Variant child rows)
- Creates a Frappe System Notification visible in the desk notification bell
- One notification per item — avoids spam if this runs multiple times
"""

import frappe


def check_low_stock():
    """
    Entry point called by Frappe scheduler daily.

    Queries all active POS Items, computes effective stock, and creates
    a notification for any item below its low_stock_threshold.
    """
    items = frappe.get_all(
        "POS Item",
        filters={"is_active": 1},
        fields=["name", "item_name", "stock_qty", "has_variants", "low_stock_threshold"],
    )

    alerts_sent = 0

    for item in items:
        threshold = item.get("low_stock_threshold") or 10
        effective_stock = _get_effective_stock(item)

        if effective_stock < threshold:
            _create_notification(item["item_name"], effective_stock, threshold)
            alerts_sent += 1

    frappe.log_error(
        title="SmartPOS Low Stock Check",
        message=f"Check complete. {alerts_sent} low-stock alert(s) created.",
    ) if alerts_sent else None

    return alerts_sent


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_effective_stock(item: dict) -> int:
    """
    Return total available stock for an item.

    For variant items: sum stock_qty across all POS Item Variant child rows.
    For regular items: read stock_qty directly.
    """
    if item.get("has_variants"):
        rows = frappe.get_all(
            "POS Item Variant",
            filters={"parent": item["name"]},
            fields=["stock_qty"],
        )
        return sum(r.get("stock_qty") or 0 for r in rows)

    return item.get("stock_qty") or 0


def _create_notification(item_name: str, current_qty: int, threshold: int):
    """
    Create a Frappe Notification document so the alert appears in Desk.
    Frappe's built-in Notification system handles delivery to all System Managers.
    """
    # Avoid duplicate notifications for the same item on the same day
    today = frappe.utils.today()
    subject = f"Low Stock: {item_name}"

    already_exists = frappe.db.exists(
        "Notification Log",
        {
            "subject": subject,
            "creation": [">=", today],
        },
    )
    if already_exists:
        return  # already notified today

    # frappe.sendmail sends email to System Manager users
    # frappe.publish_realtime sends a desktop popup
    system_managers = frappe.get_all(
        "Has Role",
        filters={"role": "System Manager", "parenttype": "User"},
        fields=["parent"],
        pluck="parent",
    )

    for user in system_managers:
        frappe.publish_realtime(
            event="msgprint",
            message=f"⚠️ Low stock alert: <b>{item_name}</b> — {current_qty} units left (threshold: {threshold})",
            user=user,
        )

    # Also log it in Frappe's Notification Log for the notification bell
    notification = frappe.new_doc("Notification Log")
    notification.subject = subject
    notification.email_content = (
        f"<p>Item <b>{item_name}</b> has only <b>{current_qty}</b> units remaining.</p>"
        f"<p>Reorder threshold is set to <b>{threshold}</b> units.</p>"
        f"<p>Please restock soon to avoid stockouts.</p>"
    )
    notification.for_user = "Administrator"
    notification.type = "Alert"
    notification.document_type = "POS Item"
    notification.document_name = item_name
    notification.insert(ignore_permissions=True)
    frappe.db.commit()
