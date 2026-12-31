"""Verify an explicitly selected synthetic proposal against a local ERPNext sandbox."""
import argparse
import base64
import json
import os
from pathlib import Path
import time
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from uuid import UUID


def fetch(url, authorization, method="GET"):
    request = Request(url, headers={"Authorization": authorization}, method=method)
    with urlopen(request, timeout=15) as response:
        return json.load(response)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("proposal_id", type=UUID)
    parser.add_argument("--approve", action="store_true", help="Approve this synthetic proposal")
    args = parser.parse_args()
    app_url = os.environ.get("ERP_URL", "http://127.0.0.1:8080")
    erpnext_url = os.environ["ERPNEXT_URL"].rstrip("/")
    credentials = f"approver:{os.environ['APPROVER_PASSWORD']}"
    auth = "Basic " + base64.b64encode(credentials.encode()).decode()
    token = Path(os.environ["ERPNEXT_TOKEN_FILE"]).read_text().strip()
    path = f"{app_url}/api/proposals/{args.proposal_id}"
    if args.approve:
        fetch(path + "/approval", auth, "POST")
    deadline = time.monotonic() + 60
    while True:
        proposal = fetch(path, auth)
        if proposal["status"] == "SENT":
            break
        if proposal["status"] == "FAILED" or time.monotonic() >= deadline:
            raise RuntimeError(f"Delivery not confirmed: {proposal['status']}")
        time.sleep(1)

    query = urlencode({
        "filters": json.dumps([["custom_supplychain_id", "=", str(args.proposal_id)]]),
        "fields": '["name"]', "limit_page_length": 2,
    })
    resource = erpnext_url + "/api/resource/Purchase%20Order"
    matches = fetch(resource + "?" + query, "token " + token)["data"]
    assert len(matches) == 1, "Expected exactly one ERPNext document"
    assert matches[0]["name"] == proposal["externalReference"]
    draft = fetch(resource + "/" + quote(matches[0]["name"], safe=""), "token " + token)["data"]
    assert draft["docstatus"] == 0, "Expected a draft"
    assert draft["company"] == os.environ["ERPNEXT_COMPANY"]
    assert draft["supplier"] == json.loads(os.environ["ERPNEXT_SUPPLIER_MAPPING"])[proposal["supplier"]]
    assert len(draft["items"]) == 1
    assert draft["items"][0]["item_code"] == json.loads(os.environ["ERPNEXT_ITEM_MAPPING"])[proposal["sku"]]
    assert draft["items"][0]["qty"] == proposal["quantity"]
    print(f"PASS proposal {args.proposal_id} -> ERPNext {draft['name']}, one matching draft")


if __name__ == "__main__":
    main()
