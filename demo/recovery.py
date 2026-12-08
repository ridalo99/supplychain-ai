"""Exercise a partner outage and replay on an isolated local Compose project."""
import argparse
import subprocess
import time
from uuid import uuid4

from e2e import history, request, wait_ready


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True, help="Name of the isolated, running Compose project")
    parser.add_argument("--terminal", action="store_true", help="Wait for five failures and test manual retry")
    args = parser.parse_args()
    compose = ["docker", "compose", "--env-file", ".env.example", "-p", args.project]
    wait_ready()
    order_id = uuid4()
    proposal = f"/api/proposals/{order_id}"
    request("PUT", f"/api/imports/{order_id}", 200, body=history("BRG-6205"))
    request("PUT", proposal, 200)
    subprocess.run([*compose, "stop", "partner"], check=True)
    try:
        request("POST", proposal + "/approval", 200, role="approver")
        deadline = time.monotonic() + (110 if args.terminal else 18)
        while time.monotonic() < deadline:
            audit = request("GET", proposal + "/audit", 200)
            expected = "FAILED:" if args.terminal else "RETRY:"
            if any(row["action"].startswith(expected) for row in audit):
                break
            time.sleep(0.5)
        else:
            raise AssertionError("Outbox did not record the partner outage")
    finally:
        subprocess.run([*compose, "start", "partner"], check=True)
    if args.terminal:
        assert request("GET", proposal, 200)["status"] == "FAILED"
        request("POST", proposal + "/retry", 403)
        request("POST", proposal + "/retry", 200, role="approver")
        request("POST", proposal + "/retry", 409, role="approver")
    for _ in range(80):
        final = request("GET", proposal, 200)
        if final["status"] == "SENT":
            break
        assert final["status"] != "FAILED", final
        time.sleep(0.5)
    assert final["status"] == "SENT" and final["externalReference"] == f"ERP-{order_id}"
    audit = request("GET", proposal + "/audit", 200)
    assert audit[0]["action"] == "APPROVED" and audit[-1]["action"] == "SENT"
    if args.terminal:
        manual = [row for row in audit if row["action"] == "RETRY_REQUESTED"]
        assert len(manual) == 1 and manual[0]["actor"] == "approver", audit
    print("PASS partner outage, recorded retry and eventual delivery", flush=True)

    subprocess.run([*compose, "restart", "partner"], check=True)
    subprocess.run([*compose, "exec", "-T", "partner", "python", "-", str(order_id)],
                   input=REPLAY, text=True, check=True)


REPLAY = """
import json
import sqlite3
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

order_id = sys.argv[1]
with sqlite3.connect('/data/orders.sqlite') as connection:
    payload, reference = connection.execute(
        'select payload, reference from orders where id = ?', (order_id,)).fetchone()
url = 'http://127.0.0.1:8000/orders/' + order_id
for attempt in range(20):
    try:
        with urlopen(Request(url, data=payload.encode(), method='PUT'), timeout=2) as response:
            assert json.load(response)['reference'] == reference
        break
    except URLError:
        if attempt == 19:
            raise
        time.sleep(0.5)
changed = json.loads(payload)
changed['quantity'] += 1
try:
    with urlopen(Request(url, data=json.dumps(changed).encode(), method='PUT'), timeout=2):
        raise AssertionError('Conflicting replay accepted')
except HTTPError as error:
    assert error.code == 409
print('PASS partner replay survives restart and conflicting payload yields 409')
"""


if __name__ == "__main__":
    main()
