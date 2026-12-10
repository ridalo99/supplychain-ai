"""Run HTTP acceptance checks against the Compose stack with Python 3.10+."""
import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
import json
import math
import os
from pathlib import Path
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import uuid4

BASE = os.environ.get("ERP_URL", "http://127.0.0.1:8080")
PASSWORDS = {
    "planner": os.environ.get("PLANNER_PASSWORD", "local-planner-demo"),
    "approver": os.environ.get("APPROVER_PASSWORD", "local-approver-demo"),
    "warehouse": os.environ.get("WAREHOUSE_PASSWORD", "local-warehouse-demo"),
    "auditor": os.environ.get("AUDITOR_PASSWORD", "local-auditor-demo"),
}


def request(method, path, status, role="planner", body=None):
    headers = {"Content-Type": "application/json"}
    if role:
        credentials = f"{role}:{PASSWORDS[role]}".encode()
        headers["Authorization"] = "Basic " + base64.b64encode(credentials).decode()
    data = json.dumps(body).encode() if body is not None else None
    call = Request(BASE + path, method=method, data=data, headers=headers)
    try:
        response = urlopen(call, timeout=8)
    except HTTPError as error:
        response = error
    with response:
        payload = response.read()
        assert response.code == status, (method, path, status, response.code, payload)
        return json.loads(payload) if payload else None


def wait_ready():
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        try:
            request("GET", "/v3/api-docs", 200)
            return
        except (URLError, ConnectionError, TimeoutError):
            time.sleep(1)
    raise AssertionError("ERP did not become ready")


def history(sku):
    weekday_effect = [3, 5, 6, 8, 11, -9, -12]
    start = date(2025, 9, 1)
    return {
        "sku": sku,
        "days": [
            {"date": (start + timedelta(days=index)).isoformat(),
             "units": 20 + index // 3 + weekday_effect[index % 7] + (index * 19 % 5) - 2}
            for index in range(84)
        ],
    }


def main():
    wait_ready()
    proposal_id = uuid4()
    imported = f"/api/imports/{proposal_id}"
    proposal = f"/api/proposals/{proposal_id}"
    data = history("BRG-6205")
    request("PUT", imported, 401, role=None, body=data)
    invalid = history("BRG-6205")
    invalid["days"][1]["date"] = invalid["days"][0]["date"]
    duplicate = request("PUT", imported, 400, body=invalid)
    assert "01.09.2025 kommt doppelt vor" in duplicate["detail"]
    invalid = history("BRG-6205")
    del invalid["days"][1]
    gap = request("PUT", imported, 400, body=invalid)
    assert "02.09.2025 fehlt" in gap["detail"]
    invalid = history("BRG-6205")
    invalid["days"][1]["units"] = -1
    units = request("PUT", imported, 400, body=invalid)
    assert "Tageswert 2" in units["detail"] and "Stückzahl" in units["detail"]
    receipt = request("PUT", imported, 200, body=data)
    assert receipt["days"] == 84
    assert receipt == request("PUT", imported, 200, body=data)
    invalid = history("BRG-6205")
    invalid["days"][0]["units"] += 1
    request("PUT", imported, 409, body=invalid)
    print("PASS import validation, authentication and replay")

    first = request("PUT", proposal, 200)
    assert first["status"] == "PROPOSED" and first["quantity"] > 0
    assert first["quantity"] == math.ceil(first["forecast"]["demand"]) - first["onHand"]
    assert first["forecast"]["cutoff"] == data["days"][-1]["date"]
    evaluation = first["forecast"]["evaluation"]
    assert evaluation["selectionStart"] == data["days"][-14]["date"]
    assert evaluation["selectionEnd"] == data["days"][-8]["date"]
    assert evaluation["testStart"] == data["days"][-7]["date"]
    assert evaluation["testEnd"] == data["days"][-1]["date"]
    assert 0 <= evaluation["selected"]["wape"] < evaluation["baseline"]["wape"]
    assert evaluation["selected"]["mae"] < evaluation["baseline"]["mae"]
    history_window = request("GET", proposal + "/history", 200)
    assert history_window == data["days"][-28:]
    daily = first["forecast"]["daily"]
    assert len(daily) == first["leadDays"]
    cutoff = date.fromisoformat(first["forecast"]["cutoff"])
    assert [row["date"] for row in daily] == [
        (cutoff + timedelta(days=offset)).isoformat() for offset in range(1, first["leadDays"] + 1)
    ]
    assert math.isclose(sum(row["units"] for row in daily), first["forecast"]["demand"], abs_tol=0.00002)
    assert first == request("PUT", proposal, 200)
    request("POST", proposal + "/approval", 403)
    request("POST", proposal + "/retry", 403)
    request("POST", proposal + "/retry", 409, role="approver")

    no_shortage = uuid4()
    request("PUT", f"/api/imports/{no_shortage}", 200, body=history("FLT-084"))
    assert request("PUT", f"/api/proposals/{no_shortage}", 200)["quantity"] == 0
    request("POST", f"/api/proposals/{no_shortage}/approval", 409, role="approver")
    print(f"PASS forecast {first['forecast']['model']}, shortage {first['quantity']} units, role and zero-quantity checks")

    with ThreadPoolExecutor(max_workers=2) as executor:
        responses = list(executor.map(
            lambda _: request("POST", proposal + "/approval", 200, role="approver"), range(2)))
        assert all(item["status"] in {"APPROVED", "SENT"} for item in responses)
    deadline = time.monotonic() + 25
    while time.monotonic() < deadline:
        final = request("GET", proposal, 200)
        if final["status"] == "SENT":
            break
        assert final["status"] != "FAILED", final
        time.sleep(0.5)
    assert final["status"] == "SENT" and final["externalReference"] == f"ERP-{proposal_id}", final
    audit = request("GET", proposal + "/audit", 200, role="approver")
    assert [row["action"] for row in audit] == ["APPROVED", "SENT"], audit
    assert [row["actor"] for row in audit] == ["approver", "erp-dispatcher"], audit
    assert request("POST", proposal + "/approval", 200, role="approver") == final
    print("PASS concurrent approval, external receipt and audit")

    exercise = Path(__file__).resolve().parents[1] / "web/public/absatz-challenge-112-tage.json"
    challenge_id = uuid4()
    data = json.loads(exercise.read_text())
    receipt = request("PUT", f"/api/imports/{challenge_id}", 200, body=data)
    assert receipt["days"] == 112
    challenging = request("PUT", f"/api/proposals/{challenge_id}", 200)
    assert challenging["quantity"] == 499
    print("PASS 112-day practical exercise, 499-unit proposal")

    rejected_path = f"/api/proposals/{challenge_id}"
    request("POST", rejected_path + "/explanation", 403, role="auditor")
    auditor = request("GET", "/api/session", 200, role="auditor")
    assert auditor["canAudit"] and not auditor["canApprove"] and not auditor["canPlan"]
    request("POST", rejected_path + "/approval", 403, role="auditor")
    request("POST", rejected_path + "/rejection", 403, body={"reason": "Außerhalb des Einkaufsplans"})
    request("POST", rejected_path + "/rejection", 400, role="approver", body={"reason": "  "})
    rejected = request("POST", rejected_path + "/rejection", 200, role="approver",
                       body={"reason": "  Außerhalb des Einkaufsplans  "})
    assert rejected["status"] == "REJECTED" and rejected["externalReference"] is None
    request("POST", rejected_path + "/approval", 409, role="approver")
    audit = request("GET", rejected_path + "/audit", 200, role="auditor")
    assert len(audit) == 1 and audit[0]["action"] == "REJECTED"
    assert audit[0]["actor"] == "approver" and audit[0]["reason"] == "Außerhalb des Einkaufsplans"
    print("PASS reviewer isolation, rejection reason and blocked subsequent approval")

    search = "/api/policies/questions"
    request("POST", search, 401, role=None, body={"question": "Lieferhorizont"})
    answer = request("POST", search, 200, body={"question": "Verspätete Lieferung nach Lieferhorizont"})
    source = answer["selected"]
    assert answer["mode"] in ("search", "model") and source["document"] == "EINKAUF-01"
    assert source["version"] == 1 and source["section"] == 1
    assert request("GET", "/api/policies/EINKAUF-01/1/1", 200, role="auditor") == source
    for role in ("planner", "warehouse", "auditor"):
        assert request("POST", search, 200, role=role, body={"question": "Sonderkondition"})["mode"] == "none"
        request("GET", "/api/policies/KONDITIONEN-01/1/1", 404, role=role)
    internal = request("POST", search, 200, role="approver", body={"question": "Sonderkondition"})
    assert internal["selected"]["document"] == "KONDITIONEN-01"
    assert request("GET", "/api/policies/KONDITIONEN-01/1/1", 200, role="approver") == internal["selected"]
    print("PASS policy citations, no-match response and purchasing-only access")

    def create_newer(_):
        ident = uuid4()
        request("PUT", f"/api/imports/{ident}", 200, body=history("FLT-084"))
        request("PUT", f"/api/proposals/{ident}", 200)

    with ThreadPoolExecutor(max_workers=4) as executor:
        list(executor.map(create_newer, range(26)))
    assert str(proposal_id) not in [item["id"] for item in request("GET", "/api/proposals", 200)]
    page_one = request("GET", "/api/proposals/worklist", 200)
    page_two = request("GET", "/api/proposals/worklist?page=2", 200)
    assert len(page_one["items"]) == 25 and page_one["pages"] > 1 and page_two["page"] == 2
    worklist = request("GET", f"/api/proposals/worklist?queue=RECEIVING&q=ERP-{proposal_id}", 200)
    assert worklist["total"] == 1 and worklist["items"][0]["remaining"] == first["quantity"], worklist
    by_supplier = request("GET", "/api/proposals/worklist?status=SENT&q=nord%20industriebedarf", 200)
    assert str(proposal_id) in [item["id"] for item in by_supplier["items"]]
    request("GET", "/api/proposals/worklist?page=0", 400)
    print("PASS worklist search, pagination and open receipt older than latest 25 proposals")

    request("POST", proposal + "/assistant", 403, role="auditor", body={"question": "Was ist noch offen?"})
    reply = request("POST", proposal + "/assistant", 200, body={"question": "Wie viel ist beim Wareneingang noch offen?"})
    assert reply["tool"] == "get_receiving_summary" and f"Offen: {first['quantity']} Stück." in reply["message"], reply
    for role, expected in (("planner", None), ("approver", "KONDITIONEN-01")):
        reply = request("POST", proposal + "/assistant", 200, role=role, body={"question": "Sonderkondition"})
        source = reply["source"]
        assert (source["document"] if source else None) == expected, reply
    print("PASS contextual assistant, receipt facts and role-filtered original source")


if __name__ == "__main__":
    main()
