# System architecture

[Back to README](../README.md) · [API reference](api.md) · [Technical decisions](technical-decisions.md)

SupplyChain AI is a local, role-based procurement application. The diagram describes the checked-in implementation (not the proposed production platform). The only required runtime network is the local Compose network. Optional external integrations are labelled explicitly.

```mermaid
flowchart TB
    subgraph Users["Local demo accounts"]
        P["Planner: imports and proposals"]
        B["Buyer: supplier data and decisions"]
        W["Warehouse: receipt bookings"]
        A["Auditor: read and audit"]
    end
    subgraph Stack["SupplyChain Compose stack"]
        UI["Angular workbench<br/>Nginx reverse proxy"]
        SEC["Spring Security<br/>Basic authentication + roles"]
        subgraph ERP["Spring Boot modular application"]
            IMP["Sales imports and planning"]
            INV["Inventory, ingredients, receipts"]
            BUY["Suppliers and approval"]
            CAF["Café and pizzeria reviews"]
            AI["Assistant / guide / policy search"]
            BI["Dashboard and risk queries"]
            D["Outbox dispatcher<br/>retry and reconciliation"]
            GW["OrderGateway"]
        end
        DB[("PostgreSQL 17<br/>Flyway migrations")]
        FC["FastAPI forecasting<br/>deterministic models"]
        PS["Default partner HTTP sandbox"]
        SQ[("SQLite")]
    end
    O["Optional Ollama endpoint"]
    N["Optional NVIDIA endpoint"]
    T["Optional Tavily supplier search"]
    E["Optional separate ERPNext demo<br/>Purchase Order draft"]
    P --> UI
    B --> UI
    W --> UI
    A --> UI
    UI --> SEC
    SEC --> IMP
    SEC --> INV
    SEC --> BUY
    SEC --> CAF
    SEC --> AI
    SEC --> BI
    IMP --> FC
    IMP --> DB
    INV --> DB
    BUY --> DB
    CAF --> DB
    AI --> DB
    BI --> DB
    DB --> D
    D --> GW
    GW --> PS
    PS --> SQ
    GW --> E
    CAF -. "manual approved export" .-> E
    AI -. "optional inference" .-> O
    AI -. "opt-in inference" .-> N
    BUY -. "explicit search" .-> T
```

## Component boundaries

| Component | Responsibility | Source |
|---|---|---|
| Angular workbench | Role-specific views, validation feedback, charts, chat, supplier and ingredient workflows | [web](../web) |
| Nginx | Serves compiled frontend and proxies /api to the Java service | [nginx.conf](../web/nginx.conf) |
| ERP backend | Authoritative validation, procurement calculations, access checks, decisions and audits | [erp](../erp) |
| PostgreSQL | Domain data, proposal evidence, receipts, history, outbox, supplier data and optional per-account saved chat history | [Flyway migrations](../erp/src/main/resources/db/migration) |
| Forecast service | Receives bounded daily series + horizon, returns forecasts and evaluation; not a persistence service | [app.py](../forecast/app.py) |
| External adapters | Local stub or ERPNext; stable IDs and response reconciliation | [delivery](../erp/src/main/java/io/supplychain/delivery) |
| Assistance | Read-only facts, bounded context, optional model analysis, policy sources, dashboard and risk summaries | [assistance](../erp/src/main/java/io/supplychain/assistance), [knowledge](../erp/src/main/java/io/supplychain/knowledge) |

## Industrial procurement sequence

```mermaid
sequenceDiagram
    actor Planner
    actor Buyer
    participant ERP as Spring Boot
    participant F as FastAPI
    participant DB as PostgreSQL
    participant D as Dispatcher
    participant G as Partner adapter
    Planner->>ERP: PUT import with UUID
    ERP->>DB: validate and persist daily series
    Planner->>ERP: PUT proposal with same UUID
    ERP->>F: history and planning horizon
    F-->>ERP: selected forecast + holdout evidence
    ERP->>DB: store proposal and calculation
    ERP-->>Planner: proposal and ERP facts
    Buyer->>ERP: approve proposal
    ERP->>DB: recheck position; transaction: approval + audit + outbox
    ERP-->>Buyer: approved
    D->>DB: select and lock pending outbox entry
    D->>G: transfer with stable UUID
    alt accepted and verified
        G-->>D: stable external reference
        D->>DB: status SENT + audit
    else timeout or recoverable failure
        D->>DB: retry according to delivery rules
    else terminal conflict
        D->>DB: failed status for review
    end
```

For ERPNext, the adapter looks up the stable custom ID before creating a draft and verifies the returned company, supplier, item, quantity and draft status. The destination must enforce uniqueness. **SENT means the destination confirmed the draft, not that a real supplier received an order.** See the [adapter contract](erpnext-integration.md) and [recorded industrial integration](erpnext-testprotokoll.md).

Goods-receipt updates and corrections belong to the warehouse role. Subsequent planning considers remaining inbound stock, with proposal freshness checked at approval. Gastronomy uses a separate review flow: submit ingredient demand, approve locally and manually export an approved draft if ERPNext is configured.

## Trust boundaries and deployment

- Host ports 4200 and 8080 bind to loopback by default. Forecast and default partner services are internal to the Compose network.
- Spring Security controls API methods. The browser does not confer authority, and agent tool selection does not bypass backend authorization.
- Optional model calls may include business facts and bounded conversation context. Model output is advisory and separate from authoritative values; numeric checks do not prove semantic correctness.
- The demo credentials and shared-account memory are intentionally local. Do not expose the demo unchanged to the public Internet. Individual authentication, transport security, hardened deployment, secret rotation and privacy review remain prerequisites.
- Provider credentials are configuration secrets; ERPNext tokens are mounted via the Compose overlay rather than committed to source.

For the physical runtime, see [Compose configuration](../compose.yaml) and [ERPNext overlay](../compose.erpnext.yaml). For business entities, see the [data model](datenmodell.md).
