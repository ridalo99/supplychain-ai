"""Local ERP contract sandbox with a durable idempotency key."""
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import sqlite3
from uuid import UUID

DATABASE = "/data/orders.sqlite"


def receive(order_id, payload):
    reference = f"ERP-{order_id}"
    with closing(sqlite3.connect(DATABASE)) as connection, connection:
        connection.execute("insert into orders values (?, ?, ?) on conflict do nothing",
                           (order_id, payload, reference))
        original, receipt = connection.execute(
            "select payload, reference from orders where id = ?", (order_id,)).fetchone()
        return (200, {"reference": receipt}) if original == payload else (409, {"error": "Payload conflict"})


class Partner(BaseHTTPRequestHandler):
    def do_PUT(self):
        try:
            prefix, raw_id = self.path.rsplit("/", 1)
            order_id = str(UUID(raw_id))
            size = int(self.headers["Content-Length"])
            if prefix != "/orders" or not 1 <= size <= 4096:
                raise ValueError("Invalid request")
            body = json.loads(self.rfile.read(size))
            if (body["id"] != order_id or type(body["quantity"]) is not int or body["quantity"] <= 0
                    or not body["sku"] or not body["supplier"]):
                raise ValueError("Invalid order")
        except (ValueError, KeyError, TypeError):
            self.reply(400, {"error": "Invalid order"})
            return
        self.reply(*receive(order_id, json.dumps(body, sort_keys=True)))

    def reply(self, status, body):
        content = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    with closing(sqlite3.connect(DATABASE)) as connection, connection:
        connection.execute("create table if not exists orders (id text primary key, payload text, reference text)")
    ThreadingHTTPServer(("0.0.0.0", 8000), Partner).serve_forever()
