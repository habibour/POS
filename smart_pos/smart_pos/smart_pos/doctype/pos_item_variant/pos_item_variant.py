import frappe
from frappe.model.document import Document


class POSItemVariant(Document):
    # Child table — all validation is delegated to the parent POSItem controller
    # so we keep this class intentionally minimal.
    pass
