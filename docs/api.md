# HTTP API reference

[Back to README](../README.md) · [Architecture](architecture.md)

The Java backend exposes a runtime-generated OpenAPI document through springdoc. This guide lists the main workflows; the running contract is authoritative for complete schemas.

## Discover the live contract

Start the local Compose stack following the [quick start](../README.md#quick-start). The API is bound to loopback on port 8080 by default. All endpoints, including the OpenAPI JSON, require HTTP Basic authentication using a local demo account.

```bash
curl -u planner:local-planner-demo \
  http://127.0.0.1:8080/v3/api-docs > openapi.local.json
curl -u planner:local-planner-demo \
  http://127.0.0.1:8080/api/session
```

These example passwords are for the isolated demo only. A configured installation uses its own credentials. Browser-facing requests are proxied under `/api/`; the OpenAPI contract can be fetched directly from the backend.

## Core endpoints

The following roles reflect the restrictions in [Access.java](../erp/src/main/java/io/supplychain/security/Access.java). "All" means the authenticated local demo roles. Individual queries and response fields can apply additional business- or role-specific filtering.

| Method and path | Role | Purpose |
|---|---|---|
| GET /api/session | All | Current account, permissions and integration flags |
| PUT /api/imports/{id} | planner | Store validated historical sales series |
| PUT /api/proposals/{id} | planner | Create proposal for the same import UUID |
| GET /api/proposals | All | Recent proposal summaries |
| GET /api/proposals/worklist | All | Filter and page worklist |
| GET /api/proposals/{id} | All | Read proposal and forecast evidence |
| GET /api/proposals/{id}/history | All | Recent historical demand |
| GET /api/proposals/{id}/audit | All | Audited decisions and delivery events |
| GET /api/proposals/{id}/suppliers | All | Compare stored offers for the proposal |
| POST /api/proposals/{id}/approval | approver | Approve a current, eligible proposal |
| POST /api/proposals/{id}/rejection | approver | Reject with mandatory reason |
| POST /api/proposals/{id}/retry | approver | Retry failed delivery |
| GET /api/proposals/{id}/receipts | All | Order / receipt summary |
| GET /api/proposals/{id}/receipts/bookings | All | Receipt records |
| PUT /api/proposals/{id}/receipts/{receiptId} | warehouse | Book receipt using stable UUID |
| PUT /api/proposals/{id}/receipts/{receiptId}/corrections/{correctionId} | warehouse | Reverse some or all of a booking with a documented reason |
| GET /api/inventory | All | Stock list |
| GET /api/inventory/{sku} | All | Item stock and inbound position |
| GET /api/suppliers | approver | Supplier directory |
| GET /api/suppliers/search | approver | Explicit external supplier search |
| PUT /api/suppliers/{id} | approver | Update supplier and versioned conditions |
| GET /api/ingredients | All | Ingredient catalog and location stock (location=Nord or Sued) |
| PUT /api/ingredients/{sku} | planner, warehouse | Update versioned ingredient stock for a location |
| PUT /api/cafe-reviews/{id} | planner | Store ingredient need/stock review; optional draft flag |
| GET /api/cafe-reviews | planner, approver | List accessible ingredient reviews |
| POST /api/cafe-reviews/{id}/{decision} | approver | Local APPROVED/REJECTED decision |
| POST /api/cafe-reviews/{id}/erpnext | approver | Explicit export of approved review to ERPNext, if configured |
| POST /api/cafe-reviews/{id}/assistant | planner, approver | Query ingredient review |
| POST /api/proposals/{id}/explanation | planner, approver | Grounded proposal explanation |
| POST /api/proposals/{id}/assistant | planner, approver | Questions, scenarios and guided procurement review |
| POST /api/policies/questions | All | Search role-appropriate policy passages |
| GET /api/policies/{document}/{version}/{section} | All | Read authorized source passage |
| POST /api/guide | All | Contextual, role-aware assistance |
| GET /api/guide/memory | All | Read explicitly saved conversation snapshot |
| POST /api/guide/memory | All | Save snapshot or delete with empty history |
| GET /api/guide/risks | All | Inventory / overdue receipt alerts |
| GET /api/dashboard | All | Role-aware dashboard |
| POST /api/dashboard/summary | All | Optional model summary |

## Reproduce the industrial workflow without the UI

Run against **fresh, local demo data**. These calls modify the local sandbox.

```bash
ID=$(python3 -c 'from uuid import uuid4; print(uuid4())')
curl -u planner:local-planner-demo -H 'Content-Type: application/json' \
  -X PUT "http://127.0.0.1:8080/api/imports/$ID" \
  --data-binary @web/public/absatz-challenge-112-tage.json
curl -u planner:local-planner-demo -X PUT \
  "http://127.0.0.1:8080/api/proposals/$ID"
curl -u approver:local-approver-demo -X POST \
  "http://127.0.0.1:8080/api/proposals/$ID/approval"
curl -u auditor:local-auditor-demo \
  "http://127.0.0.1:8080/api/proposals/$ID/audit"
```

Poll the proposal until the default sandbox confirms the external reference; inspect its audit. The import body consists of `sku` and an array of `{"date":"YYYY-MM-DD","units": integer}` entries. Supply 28–366 completed calendar days, strictly ascending and consecutive, with explicit zeros for days with no sales. A reused import UUID accepts identical data but rejects mismatches.

For receipt bookings, use a unique receipt UUID and nonblank delivery-note reference and JSON `{"quantity":1,"deliveryNote":"DEMO-1"}` only after a confirmed transfer and with sufficient remaining quantity. A correction has its own UUID and JSON `{"quantity":1,"reason":"Demo correction"}`. Rejections use `{"reason":"Review declined"}`. For automated checks of the HTTP lifecycle, see [demo/e2e.py](../demo/e2e.py) and [demo/procurement.py](../demo/procurement.py).

## Forecast service contract (internal)

The Python service is internal to the Compose stack, typically accessible to Java at `http://forecast:8000`. It exposes `POST /forecast` with `days` (28–366 consecutive date/unit values) and `horizon` (1–28 days). The response contains cutoff, selected model, total demand, daily predictions, model-selection MAE values, and chronological test-period accuracy (MAE/WAPE for selected and baseline). FastAPI exposes its own schema at `/openapi.json` in the internal service. The [source](../forecast/app.py) and [tests](../forecast/test_app.py) document input validation and model decisions.

## Error behavior and idempotency

| Status | Example |
|---|---|
| 400 | Duplicate/missing dates, invalid payload, missing rejection reason |
| 401 | No valid credentials |
| 403 | Wrong role (e.g. planner attempts approval) |
| 404 | Unknown import, product or inaccessible record |
| 409 | UUID reused with different data, obsolete proposal, invalid transition or integration conflict |
| 422 | Unsupported ingredient/unit in the ERPNext export |
| 502/503 | Failed or unavailable optional ERPNext transfer |

Retrying a confirmed order must preserve its UUID. A transport timeout is ambiguous, not proof that the external system did nothing. See [ERPNext integration](erpnext-integration.md) for draft verification and limitations. The API is for local demonstration, not an exposed production endpoint.
