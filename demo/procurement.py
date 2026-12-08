"""Verify inventory planning and concurrent approval on a fresh demo database."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from uuid import uuid4

from e2e import request, wait_ready


def propose(payload):
    ident = uuid4()
    request("PUT", f"/api/imports/{ident}", 200, body=payload)
    return request("PUT", f"/api/proposals/{ident}", 200)


def approve(proposal):
    path = f"/api/proposals/{proposal['id']}/approval"
    try:
        request("POST", path, 200, role="approver")
        return 200
    except AssertionError as error:
        if error.args and isinstance(error.args[0], tuple) and error.args[0][3] == 409:
            return 409
        raise


def main():
    wait_ready()
    fixture = Path(__file__).resolve().parents[1] / "web/public/beschaffung-demo.json"
    payload = json.loads(fixture.read_text())
    drafts = [propose(payload), propose(payload)]
    for draft in drafts:
        assert draft["quantity"] == 168, draft
        assert draft["inventoryPosition"] == {
            "inbound": 100, "reserved": 25, "safetyStock": 35, "horizonEnd": "2025-11-30",
        }, draft
    offers_path = f"/api/proposals/{drafts[0]['id']}/suppliers"
    request("GET", offers_path, 401, role=None)
    comparison = request("GET", offers_path, 200, role="approver")
    assert comparison["plannedSupplier"] == "Rhein Pumpentechnik"
    assert comparison["currency"] == "EUR"
    best, planned, minimum, late = comparison["offers"]
    assert best["supplier"] == "Elbe Pumpenservice" and best["netTotal"] == 2024.40, best
    assert planned["supplier"] == comparison["plannedSupplier"] and planned["orderQuantity"] == 168, planned
    assert minimum["minimumQuantity"] == minimum["orderQuantity"] == 200 and minimum["netTotal"] == 2380
    assert late["withinHorizon"] is False and late["netTotal"] < best["netTotal"], late
    assert best["expectedOn"] == "2025-11-29", best
    explanation = request("POST", f"/api/proposals/{drafts[0]['id']}/explanation", 200)
    assert explanation["mode"] in ("facts", "model")
    assert explanation["facts"]["quantity"] == 168
    assert explanation["facts"]["offers"] == comparison["offers"]
    assert "Elbe Pumpenservice hat das günstigste rechtzeitige Angebot" in explanation["interpretation"]
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(approve, drafts)) == [200, 409]
    replanned = propose(payload)
    assert replanned["inventoryPosition"]["inbound"] == 268, replanned
    assert replanned["quantity"] == 0, replanned
    assert request("GET", f"/api/proposals/{replanned['id']}/suppliers", 200)["offers"] == []
    print("PASS supplier horizon, decimal price, minimum quantity and read-only access")
    print("PASS inventory policy, partial and late receipts, concurrent approval and duplicate prevention")


if __name__ == "__main__":
    main()
