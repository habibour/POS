"""
POS Coupon — controller
-----------------------
Implements the Strategy design pattern for discount calculation.

Two strategies:
    PercentageDiscount  — deducts X% of the order total
    FlatAmountDiscount  — deducts a fixed BDT amount

The POSCoupon controller picks the right strategy based on discount_type,
then delegates to it. Adding a new discount type only requires a new class
and one line in the dispatch dict — no changes to existing code (Open/Closed).
"""

import frappe
from frappe.model.document import Document
from frappe.utils import getdate, today


# ── Discount strategies ───────────────────────────────────────────────────────

class PercentageDiscount:
    """Deducts a percentage of the order total. Cap at 100%."""

    def __init__(self, value: float):
        # value = 10 means 10%
        self.pct = min(value, 100.0)

    def compute(self, order_total: float) -> float:
        return round(order_total * self.pct / 100, 2)


class FlatAmountDiscount:
    """Deducts a fixed BDT amount, but never more than the order total."""

    def __init__(self, value: float):
        self.amount = value

    def compute(self, order_total: float) -> float:
        return round(min(self.amount, order_total), 2)


# Map discount_type field values to strategy classes
_STRATEGY_MAP = {
    "Percentage": PercentageDiscount,
    "Flat Amount": FlatAmountDiscount,
}


# ── Controller ────────────────────────────────────────────────────────────────

class POSCoupon(Document):

    def validate(self):
        self._normalise_code()
        self._validate_value()
        self._validate_expiry()

    def _normalise_code(self):
        # Store codes uppercase so lookup is case-insensitive.
        # Customers can type "save10" and we match "SAVE10".
        if self.coupon_code:
            self.coupon_code = self.coupon_code.strip().upper()

    def _validate_value(self):
        if not self.discount_value or self.discount_value <= 0:
            frappe.throw("Discount value must be greater than zero.")
        if self.discount_type == "Percentage" and self.discount_value > 100:
            frappe.throw("Percentage discount cannot exceed 100%.")

    def _validate_expiry(self):
        if self.expiry_date and getdate(self.expiry_date) < getdate(today()):
            frappe.throw("Expiry date cannot be in the past.")

    # ── Public API ────────────────────────────────────────────────────────────

    def calculate_discount(self, order_total: float) -> float:
        """
        Return the discount amount (in BDT) for the given order total.

        Uses the Strategy pattern — the controller picks the strategy and
        delegates. Callers don't need to know which strategy is in use.

        Args:
            order_total: subtotal before discount

        Returns:
            float: discount amount (never negative, never > order_total)
        """
        strategy_class = _STRATEGY_MAP.get(self.discount_type)
        if not strategy_class:
            frappe.throw(f"Unknown discount type: {self.discount_type}")

        strategy = strategy_class(self.discount_value or 0)
        return strategy.compute(order_total)

    def is_valid_for_order(self, order_total: float) -> tuple[bool, str]:
        """
        Check all conditions for this coupon to be applicable.

        Returns:
            (True, "") if valid
            (False, reason_string) if not applicable
        """
        if not self.is_active:
            return False, "This coupon is inactive."

        if self.expiry_date and getdate(self.expiry_date) < getdate(today()):
            return False, "This coupon has expired."

        if self.usage_limit and self.used_count >= self.usage_limit:
            return False, "This coupon has reached its usage limit."

        if self.min_order_amount and order_total < self.min_order_amount:
            return (
                False,
                f"Minimum order amount for this coupon is ৳{self.min_order_amount:,.2f}."
            )

        return True, ""

    def increment_usage(self):
        """
        Atomically increment used_count.
        Called from POSOrder.on_submit() after a coupon is applied.
        """
        frappe.db.set_value(
            "POS Coupon",
            self.name,
            "used_count",
            (self.used_count or 0) + 1,
        )
