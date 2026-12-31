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
    for doctype, field, root, child in [
        ("Supplier Group", "supplier_group_name", "All Supplier Groups", "SupplyChain Demo Suppliers"),
        ("Item Group", "item_group_name", "All Item Groups", "SupplyChain Demo Items"),
    ]:
        if not frappe.db.exists(doctype, root):
            frappe.get_doc({"doctype": doctype, field: root, "is_group": 1}).insert()
        if not frappe.db.exists(doctype, child):
            parent_field = "parent_supplier_group" if doctype == "Supplier Group" else "parent_item_group"
            frappe.get_doc({"doctype": doctype, field: child, parent_field: root, "is_group": 0}).insert()
    if not frappe.db.exists("UOM", "Nos"):
        frappe.get_doc({"doctype": "UOM", "uom_name": "Nos", "must_be_whole_number": 1}).insert()
    supplier = "SupplyChain Demo Supplier"
    if not frappe.db.exists("Supplier", supplier):
        frappe.get_doc({
            "doctype": "Supplier", "supplier_name": supplier,
            "supplier_group": "SupplyChain Demo Suppliers", "supplier_type": "Company",
        }).insert()
    if not frappe.db.exists("Item", "BRG-6205"):
        frappe.get_doc({
            "doctype": "Item", "item_code": "BRG-6205", "item_name": "Demo bearing 6205",
            "item_group": "SupplyChain Demo Items", "stock_uom": "Nos", "is_stock_item": 0,
        }).insert()
    email = "supplychain-integration@example.test"
    if not frappe.db.exists("User", email):
        frappe.get_doc({
            "doctype": "User", "email": email, "first_name": "SupplyChain Integration",
            "enabled": 1, "send_welcome_email": 0, "user_type": "System User",
            "roles": [{"role": "Purchase User"}],
        }).insert()
    user = frappe.get_doc("User", email)
    # Frappe can store API secrets as hashes. Return a new secret only once.
    credentials = None
    if not user.api_key:
        from frappe.core.doctype.user.user import generate_keys
        credentials = generate_keys(email)
        user.reload()
    from frappe.desk.page.setup_wizard.setup_wizard import enable_setup_wizard_complete
    enable_setup_wizard_complete("frappe")
    enable_setup_wizard_complete("erpnext")
    frappe.db.set_single_value("System Settings", "setup_complete", 1)
    frappe.db.set_single_value("System Settings", "time_zone", "Europe/Berlin")
    frappe.defaults.set_global_default("company", company)
    frappe.clear_cache()
    frappe.db.commit()
    if credentials:
        return {"token": credentials["api_key"] + ":" + credentials["api_secret"]}
    return {"configured": True, "api_key": user.api_key}
