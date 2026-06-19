"""
POS Order — controller
----------------------
Frappe controller lifecycle (in order):
    before_validate → validate → before_save → after_insert / on_update
    → before_submit → on_submit → before_cancel → on_cancel

New in this version:
- Coupon/discount integration (Strategy pattern via POSCoupon.calculate_discount)
- Variant-aware stock management (deduct from POS Item Variant, not POS Item)
"""

import frappe
from frappe.model.document import Document


class POSOrder(Document):

    # ── Validate ──────────────────────────────────────────────────────────────

    def validate(self):
        """Called before every save. Must pass before the doc is written to DB."""
        if not self.items:
            frappe.throw("An order must have at least one item.")
        self._validate_items()
        self._calculate_totals()
        self._apply_coupon()

    def _validate_items(self):
        for row in self.items:
            if not row.qty or row.qty <= 0:
                frappe.throw(f"Qty for '{row.item_name}' must be greater than zero.")
            if not row.rate or row.rate < 0:
                frappe.throw(f"Rate for '{row.item_name}' cannot be negative.")
            # If a variant SKU is provided, verify it belongs to the item
            if row.variant_sku:
                self._validate_variant_sku(row.item, row.variant_sku)

    def _validate_variant_sku(self, item_name: str, sku: str):
        """Ensure the provided variant SKU exists under the given item."""
        exists = frappe.db.exists(
            "POS Item Variant", {"parent": item_name, "sku": sku}
        )
        if not exists:
            frappe.throw(
                f"Variant SKU '{sku}' does not exist for item '{item_name}'."
            )

    def _calculate_totals(self):
        """
        Calculate line amounts and subtotal.
        grand_total is set later by _apply_coupon.
        """
        total = 0.0
        for row in self.items:
            row.amount = (row.qty or 0) * (row.rate or 0)
            total += row.amount
        self.total_amount = total

    def _apply_coupon(self):
        """
        Resolve the coupon (if any) and compute discount_amount + grand_total.

        Delegates discount calculation to POSCoupon.calculate_discount(),
        which uses the Strategy pattern (Percentage or Flat Amount).
        """
        if not self.coupon_code:
            self.discount_amount = 0.0
            self.grand_total = self.total_amount
            return

        coupon = frappe.get_doc("POS Coupon", self.coupon_code)
        valid, reason = coupon.is_valid_for_order(self.total_amount)
        if not valid:
            frappe.throw(reason)

        self.discount_amount = coupon.calculate_discount(self.total_amount)
        self.grand_total = max(0.0, self.total_amount - self.discount_amount)

    # ── Submit ────────────────────────────────────────────────────────────────

    def before_submit(self):
        """
        Final stock check right before submission.
        We check here (not in validate) so draft orders don't block creation.
        """
        self._check_stock_availability()

    def on_submit(self):
        """
        Called after submission (docstatus=1). Order is now immutable.
        Deduct stock from the correct location (variant row or item row).
        Increment coupon usage counter if a coupon was applied.
        """
        self._deduct_stock()
        if self.coupon_code:
            coupon = frappe.get_doc("POS Coupon", self.coupon_code)
            coupon.increment_usage()
        self.db_set("status", "Paid")

    def _check_stock_availability(self):
        """Raise if any line item would exceed available stock."""
        for row in self.items:
            available = self._get_available_stock(row)
            if available < row.qty:
                frappe.throw(
                    f"Insufficient stock for <b>{row.item_name}</b>"
                    + (f" (SKU: {row.variant_sku})" if row.variant_sku else "")
                    + f". Available: {available}, Requested: {row.qty}"
                )

    def _get_available_stock(self, row) -> int:
        """
        Return the relevant stock figure for one order line.

        Variant items: read from POS Item Variant.stock_qty (filtered by SKU).
        Regular items: read from POS Item.stock_qty.
        """
        if row.variant_sku:
            return (
                frappe.db.get_value(
                    "POS Item Variant",
                    {"parent": row.item, "sku": row.variant_sku},
                    "stock_qty",
                )
                or 0
            )
        return frappe.db.get_value("POS Item", row.item, "stock_qty") or 0

    def _deduct_stock(self):
        """
        Reduce stock_qty for each sold item.
        Variant path: update POS Item Variant row matched by parent + sku.
        Regular path: update POS Item directly.
        """
        for row in self.items:
            if row.variant_sku:
                # Variant: identify the child row by item + SKU
                variant_name = frappe.db.get_value(
                    "POS Item Variant",
                    {"parent": row.item, "sku": row.variant_sku},
                    "name",
                )
                if variant_name:
                    current = frappe.db.get_value("POS Item Variant", variant_name, "stock_qty") or 0
                    frappe.db.set_value(
                        "POS Item Variant", variant_name, "stock_qty", max(0, current - row.qty)
                    )
            else:
                current = frappe.db.get_value("POS Item", row.item, "stock_qty") or 0
                frappe.db.set_value("POS Item", row.item, "stock_qty", max(0, current - row.qty))

    # ── Cancel ────────────────────────────────────────────────────────────────

    def on_cancel(self):
        """Restore stock when an order is cancelled."""
        for row in self.items:
            if row.variant_sku:
                variant_name = frappe.db.get_value(
                    "POS Item Variant",
                    {"parent": row.item, "sku": row.variant_sku},
                    "name",
                )
                if variant_name:
                    current = frappe.db.get_value("POS Item Variant", variant_name, "stock_qty") or 0
                    frappe.db.set_value(
                        "POS Item Variant", variant_name, "stock_qty", current + row.qty
                    )
            else:
                current = frappe.db.get_value("POS Item", row.item, "stock_qty") or 0
                frappe.db.set_value("POS Item", row.item, "stock_qty", current + row.qty)

        self.db_set("status", "Cancelled")
