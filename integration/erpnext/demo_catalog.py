"""Add only synthetic suppliers and articles to an existing local demo site."""
import frappe

def run():
    assert frappe.db.exists("Company", "SupplyChain Demo")
    for name in ("Demo Filtertechnik", "Demo Pumpentechnik", "Demo Gastronomie"):
        if not frappe.db.exists("Supplier", name):
            frappe.get_doc(dict(doctype="Supplier", supplier_name=name,
                supplier_group="SupplyChain Demo Suppliers", supplier_type="Company")).insert()
    for unit in ("g", "ml"):
        if not frappe.db.exists("UOM", unit):
            frappe.get_doc(dict(doctype="UOM", uom_name=unit)).insert()
    for code, unit in {"FLT-084":"Nos","PMP-450":"Nos","coffee-beans":"g","milk":"ml",
            "croissants":"Nos","flour":"g","mozzarella":"g","tomato-sauce":"g",
            "salami":"g","mushrooms":"g","ham":"g"}.items():
        if unit != "Nos" or code == "croissants":
            code = "SC-" + code.upper()
        if not frappe.db.exists("Item", code):
            frappe.get_doc(dict(doctype="Item", item_code=code, item_name="Demo "+code,
                item_group="SupplyChain Demo Items", stock_uom=unit,is_stock_item=0)).insert()
        assert frappe.db.get_value("Item",code,"stock_uom")==unit
    frappe.db.commit()

if __name__ == "__main__":
    frappe.init(site="frontend")
    frappe.connect()
    try:
        run()
    finally:
        frappe.destroy()
