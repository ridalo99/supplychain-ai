"""Verify inventory planning and concurrent approval on a fresh demo database."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import time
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


def check_receiving(order_id, payload):
    base = f"/api/proposals/{order_id}"
    deadline = time.monotonic() + 25
    while request("GET", base, 200)["status"] != "SENT":
        assert time.monotonic() < deadline, "Missing ERP confirmation before receipt"
        time.sleep(0.5)

    path = base + "/receipts"
    initial = {"ordered": 168, "received": 0, "remaining": 168, "onHand": 140}
    assert request("GET", path, 200, role="auditor") == initial
    request("POST", base + "/approval", 403, role="warehouse")
    warehouse = request("GET", "/api/session", 200, role="warehouse")
    assert warehouse["canReceive"] and not warehouse["canApprove"]
    catalog = request("GET", "/api/inventory?q=k%C3%BChlmittelpumpe&openOnly=true", 200, role="warehouse")
    assert [item["sku"] for item in catalog["items"]] == ["PMP-450"], catalog
    assert request("GET", "/api/inventory?q=unbekannt", 200)["total"] == 0
    request("GET", "/api/inventory/UNBEKANNT", 404)
    first = f"{path}/{uuid4()}"
    for role in ("planner", "approver", "auditor"):
        request("PUT", first, 403, role=role, body={"quantity": 30, "deliveryNote": "LS-PMP-001"})
    for quantity in (0, -1, 1.5, "12", None):
        request("PUT", first, 400, role="warehouse", body={"quantity": quantity})
    request("PUT", first, 409, role="warehouse", body={"quantity": 169, "deliveryNote": "LS-PMP-001"})

    request("PUT", first, 400, role="warehouse", body={"quantity": 30})
    request("PUT", first, 400, role="warehouse", body={"quantity": 30, "deliveryNote": "  "})

    def book_first(_):
        return request("PUT", first, 200, role="warehouse", body={"quantity": 30, "deliveryNote": "LS-PMP-001"})

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert list(pool.map(book_first, range(2))) == [
            {"ordered": 168, "received": 30, "remaining": 138, "onHand": 170},
        ] * 2
    request("PUT", first, 409, role="warehouse", body={"quantity": 31, "deliveryNote": "LS-PMP-001"})
    request("PUT", f"{path}/{uuid4()}", 409, role="warehouse",
            body={"quantity": 5, "deliveryNote": "ls-pmp-001"})
    inventory = request("GET", "/api/inventory/PMP-450", 200, role="auditor")
    assert inventory["article"] == {
        "sku": "PMP-450", "name": "Kühlmittelpumpe 450", "onHand": 170, "reserved": 25, "open": 318,
    }, inventory
    current_inbound = next(row for row in inventory["inbound"] if row["proposalId"] == order_id)
    assert current_inbound["remaining"] == 138 and current_inbound["status"] == "SENT"
    assert inventory["movementTotal"] == 1
    assert inventory["movements"][0]["quantity"] == 30 and inventory["movements"][0]["actor"] == "warehouse"
    after_partial = propose(payload)
    assert after_partial["onHand"] == 170 and after_partial["inventoryPosition"]["inbound"] == 238

    def book_remainder(index):
        try:
            request("PUT", f"{path}/{uuid4()}", 200, role="warehouse",
                    body={"quantity": 137, "deliveryNote": f"LS-PMP-00{index + 2}"})
            return 200
        except AssertionError as error:
            if error.args and isinstance(error.args[0], tuple) and error.args[0][3] == 409:
                return 409
            raise

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(book_remainder, range(2))) == [200, 409]
    final = {"ordered": 168, "received": 168, "remaining": 0, "onHand": 308}
    assert request("PUT", f"{path}/{uuid4()}", 200, role="warehouse", body={"quantity": 1, "deliveryNote": "LS-PMP-004"}) == final
    assert book_first(None) == final
    assert request("GET", path, 200) == final
    events = [entry for entry in request("GET", base + "/audit", 200, role="auditor")
              if entry["action"] == "GOODS_RECEIVED"]
    assert [entry["actor"] for entry in events] == ["warehouse"] * 3
    assert [entry["reason"].split()[0] for entry in events] == ["30", "137", "1"]
    assert request("GET", base, 200)["status"] == "SENT"
    inventory = request("GET", "/api/inventory/PMP-450", 200)
    assert inventory["article"]["onHand"] == 308 and inventory["article"]["open"] == 180
    assert inventory["movementTotal"] == 3
    assert all(row["proposalId"] != order_id for row in inventory["inbound"])
    print("PASS goods receipt roles, validation, replay, competing bookings, stock, inventory workspace and audit")

    original_id = first.rsplit("/", 1)[1]
    correction = {"quantity": 20, "reason": "Lieferschein und Zählung abgeglichen"}
    attempts = [f"{first}/corrections/{uuid4()}" for _ in range(2)]
    request("PUT", attempts[0], 403, role="approver", body=correction)
    request("PUT", attempts[0], 400, role="warehouse", body={**correction, "reason": ""})
    request("PUT", attempts[0], 409, role="warehouse", body={**correction, "quantity": 31})

    def correct(candidate):
        try:
            return candidate, request("PUT", candidate, 200, role="warehouse", body=correction)
        except AssertionError as error:
            if error.args and isinstance(error.args[0], tuple) and error.args[0][3] == 409:
                return candidate, None
            raise

    with ThreadPoolExecutor(max_workers=2) as pool:
        successes = [(candidate, result) for candidate, result in pool.map(correct, attempts) if result]
    reopened = {"ordered": 168, "received": 148, "remaining": 20, "onHand": 288}
    assert len(successes) == 1 and successes[0][1] == reopened
    correction_path = successes[0][0]
    assert request("PUT", correction_path, 200, role="warehouse", body=correction) == reopened
    request("PUT", correction_path, 409, role="warehouse", body={**correction, "quantity": 19})
    assert request("GET", path, 200) == reopened
    inventory = request("GET", "/api/inventory/PMP-450", 200, role="auditor")
    assert inventory["movementTotal"] == 4 and inventory["article"]["onHand"] == 288
    reversal = next(row for row in inventory["movements"] if row["quantity"] < 0)
    assert reversal["quantity"] == -20 and reversal["receiptId"] == original_id
    assert reversal["reason"] == correction["reason"] and reversal["deliveryNote"] == "LS-PMP-001"
    originals = request("GET", path + "/bookings", 200)
    original = next(row for row in originals if row["id"] == original_id)
    assert original["quantity"] == 30 and original["correctable"] == 10
    audit = request("GET", base + "/audit", 200, role="auditor")
    events = [entry for entry in audit if entry["action"] == "GOODS_RECEIPT_CORRECTED"]
    assert len(events) == 1 and original_id in events[0]["reason"]
    print("PASS delivery-note duplicate prevention, atomic correction, concurrent attempts, replay and linked negative ledger")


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
    request("PUT", f"/api/proposals/{drafts[0]['id']}/receipts/{uuid4()}", 409,
            role="warehouse", body={"quantity": 1})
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
    scenario_path = f"/api/proposals/{drafts[0]['id']}/assistant"
    scenario_input = {"question": "Was passiert bei einem Lieferverzug?", "delayDays": 3}
    request("POST", scenario_path, 403, role="warehouse", body=scenario_input)
    request("POST", scenario_path, 400, body={**scenario_input, "delayDays": 29})
    request("POST", scenario_path, 400, body={**scenario_input, "delayDays": 1.5})
    answer = request("POST", scenario_path, 200, body=scenario_input)
    scenario = answer["scenario"]
    assert answer["tool"] == "simulate_delivery_delay" and answer["source"]["document"] == "EINKAUF-01"
    assert scenario["plannedArrival"] == "2025-11-30" and scenario["simulatedArrival"] == "2025-12-03"
    assert scenario["plannedShortage"] == 0 and scenario["simulatedShortage"] == 168
    assert scenario["alternative"]["supplier"] == "Elbe Pumpenservice"
    assert request("GET", f"/api/proposals/{drafts[0]['id']}", 200) == drafts[0]
    assert request("GET", f"/api/proposals/{drafts[0]['id']}/audit", 200) == []
    print("PASS read-only delivery delay, horizon source, timely alternative and role checks")
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(approve, drafts)) == [200, 409]
    replanned = propose(payload)
    assert replanned["inventoryPosition"]["inbound"] == 268, replanned
    assert replanned["quantity"] == 0, replanned
    assert request("GET", f"/api/proposals/{replanned['id']}/suppliers", 200)["offers"] == []
    print("PASS supplier horizon, decimal price, minimum quantity and read-only access")
    print("PASS inventory policy, partial and late planned arrivals, concurrent approval and duplicate prevention")
    winner = next(draft for draft in drafts if request("GET", f"/api/proposals/{draft['id']}", 200)["status"]
                  in ("APPROVED", "SENT"))
    check_receiving(winner["id"], payload)


if __name__ == "__main__":
    main()
