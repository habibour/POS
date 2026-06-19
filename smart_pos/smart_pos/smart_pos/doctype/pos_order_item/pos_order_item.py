import frappe
from frappe.model.document import Document


class POSOrderItem(Document):
    # Child table — no standalone lifecycle logic needed.
    # Validation (qty > 0, rate > 0) is handled in the parent POSOrder controller.
    pass
