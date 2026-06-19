import frappe
from frappe.model.document import Document


class POSCustomer(Document):

    def validate(self):
        if self.phone:
            # Strip spaces from phone numbers
            self.phone = self.phone.replace(" ", "")
