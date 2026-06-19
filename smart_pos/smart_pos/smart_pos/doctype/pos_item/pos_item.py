import frappe
from frappe.model.document import Document


class POSItem(Document):

    def validate(self):
        self._validate_price()
        self._validate_stock()
        if self.has_variants:
            self._validate_variants()

    def _validate_price(self):
        if self.price is None or self.price < 0:
            frappe.throw("Price must be zero or greater.")

    def _validate_stock(self):
        # Only validate the main stock_qty field when variants are off.
        # When variants are on, each variant row has its own stock_qty
        # validated by _validate_variants below.
        if not self.has_variants:
            if self.stock_qty is None or self.stock_qty < 0:
                frappe.throw("Stock quantity cannot be negative.")

    def _validate_variants(self):
        if not self.variants:
            frappe.throw("At least one variant is required when 'Has Variants' is enabled.")

        # SKU must be unique within this item's variant list
        skus = [v.sku for v in self.variants]
        if len(skus) != len(set(skus)):
            frappe.throw("Each variant must have a unique SKU.")

        for v in self.variants:
            if not v.sku:
                frappe.throw("Every variant must have a SKU.")
            if (v.stock_qty or 0) < 0:
                frappe.throw(f"Stock qty for variant '{v.sku}' cannot be negative.")

    def get_available_stock(self):
        """
        Return total available stock across all variants (or main stock_qty).
        Useful for display and low-stock checks.
        """
        if self.has_variants:
            return sum(v.stock_qty or 0 for v in self.variants)
        return self.stock_qty or 0

    # Embedding regeneration is wired through hooks.py → utils/ai.py
    # so this controller stays focused on data integrity only.
