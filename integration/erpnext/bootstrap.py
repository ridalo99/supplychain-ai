"""Create synthetic master data in the dedicated local ERPNext sandbox."""
import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields


def run():
    company = "SupplyChain Demo"
    if not frappe.db.exists("Company", company):
        frappe.get_doc({
            "doctype": "Company", "company_name": company, "abbr": "SCD",
            "default_currency": "EUR", "country": "Germany",
        }).insert()
    create_custom_fields({
        "Purchase Order": [{
            "fieldname": "custom_supplychain_id", "label": "SupplyChain Proposal ID",
            "fieldtype": "Data", "unique": 1, "read_only": 1, "no_copy": 1,
        }]
    })
    supplier = "SupplyChain Demo Supplier"
    if not frappe.db.exists("Supplier", supplier):
        frappe.get_doc({
            "doctype": "Supplier", "supplier_name": supplier,
            "supplier_group": "All Supplier Groups", "supplier_type": "Company",
        }).insert()
    if not frappe.db.exists("Item", "BRG-6205"):
        frappe.get_doc({
            "doctype": "Item", "item_code": "BRG-6205", "item_name": "Demo bearing 6205",
            "item_group": "All Item Groups", "stock_uom": "Nos", "is_stock_item": 0,
            "valuation_rate": 1, "standard_rate": 1,
        }).insert()
    email = "supplychain-integration@example.test"
    if not frappe.db.exists("User", email):
        frappe.get_doc({
            "doctype": "User", "email": email, "first_name": "SupplyChain Integration",
            "enabled": 1, "send_welcome_email": 0, "user_type": "System User",
            "roles": [{"role": "Purchase User"}],
        }).insert()
    user = frappe.get_doc("User", email)
    # Only generated on initial setup. Re-running preserves the API credentials.
    if not user.api_key:
        user.api_key = frappe.generate_hash(length=15)
        user.api_secret = frappe.generate_hash(length=15)
        user.save()
    frappe.db.commit()
    return {"token": user.api_key + ":" + user.get_password("api_secret")}
