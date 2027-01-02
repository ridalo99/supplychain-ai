# SupplyChain AI

**AI-Powered Enterprise Procurement & Supply Chain Platform**

[![Workflow verification](https://github.com/ridalo99/supplychain-ai/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/ridalo99/supplychain-ai/actions/workflows/verify.yml)

An independent full-stack portfolio project that connects demand forecasting, procurement, inventory, supplier analysis and ERP integration. Based on my practical experience in gastronomy and logistics, it models how companies can turn sales data into auditable purchasing decisions without giving an AI model authority to place orders.

[Quick start](#quick-start) · [Architecture](docs/architecture.md) · [API](docs/api.md) · [Engineering decisions](docs/technical-decisions.md) · [ML benchmarks](docs/ml-benchmarks.md) · [German user guide](README.de.md)

## Product walkthrough

[![Current procurement dashboard and risk overview](docs/assets/current-demo/07-dashboard.png)](docs/demo-gallery.md)

[**Watch the new 27-second product walkthrough (MP4)**](docs/assets/current-demo/portfolio-walkthrough.mp4?raw=true) · [13 authentic screenshots](docs/demo-gallery.md) · [Reproduce the capture](docs/demo-guide.md)

Captured from the running application in [GitHub Actions](https://github.com/ridalo99/supplychain-ai/actions/runs/53243607822) with synthetic data. The assistant uses its deterministic ERP-data fallback (`ERP-Daten · Direktabfrage`) in this recording; optional model-backed inference has separate evidence. All order transfers in the recording use the local partner simulator, not a production ERP.

## What the platform does

| Capability | Implementation |
|---|---|
| Forecasting & data engineering | Validated daily sales imports; trend/weekday model versus a seasonal-naive baseline; time-separated model selection and holdout evaluation using MAE and WAPE |
| Procurement & inventory | Stock position, safety stock, reservations and expected receipts inform replenishment; role-based decisions, partial receipts and corrections; supplier conditions and comparisons |
| AI-assisted decisions | Optional Ollama and NVIDIA Nemotron; role-aware read tools, bounded conversation context, policy search with sources, and a fixed multi-step review of demand and offers |
| ERP integration | Transactional outbox, stable order UUID, retry and audit trail; configurable local partner sandbox or ERPNext purchase-order draft adapter |
| Gastronomy | Café and pizzeria sales and recipe-based ingredient demand; purchasing reviews and optional manual ERPNext draft export |
| Business intelligence | Dashboard for decisions, receipts, risks, estimated values and forecast errors; Excel XML export and print/PDF view |

**AI is advisory.** Java calculates order quantities and enforces approval. Models cannot approve, reject or transmit orders. A planner may explicitly trigger the existing calculation from the chat; an approver must still decide separately. The application remains usable without an LLM.

## Architecture

```mermaid
flowchart LR
    U["Planner / Buyer / Warehouse / Auditor"] --> UI["Angular + Nginx"]
    UI --> ERP["Java 21 / Spring Boot<br/>REST + roles + procurement"]
    ERP --> DB[("PostgreSQL 17<br/>domain, audit, outbox")]
    ERP --> F["Python / FastAPI<br/>forecast and evaluation"]
    ERP --> AI["Optional LLM<br/>Ollama / NVIDIA"]
    ERP --> OUT["Outbox dispatcher"]
    OUT --> G["OrderGateway"]
    G --> S["Local HTTP partner<br/>SQLite"]
    G --> N["ERPNext sandbox<br/>draft orders"]
```

The Spring Boot service is the source of truth for business rules, permissions and order state. Approval, audit and the outbox entry are committed in one database transaction. A dispatcher sends a stable order reference to an external adapter; a timeout does not imply failure, so safe retries require idempotency and reconciliation. The forecast service is stateless and cannot write ERP records.

See the [complete architecture, data flow and trust boundaries](docs/architecture.md), [data model](docs/datenmodell.md), and [REST API reference](docs/api.md).

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | Angular 21, TypeScript, Nginx |
| Domain & integration | Java 21, Spring Boot, Spring Security, JDBC, REST, springdoc OpenAPI |
| Data & forecasting | PostgreSQL, Flyway, Python, FastAPI, Pydantic |
| AI | Ollama, optional NVIDIA Nemotron, read-only tool selection |
| Engineering & delivery | Docker Compose, GitHub Actions, JUnit, Testcontainers, pytest, Playwright |

## Quick start

Requirements: Git, Docker with Compose v2 and Internet access for the initial image build. Ollama is optional.

```bash
git clone https://github.com/ridalo99/supplychain-ai.git
cd supplychain-ai
docker compose --env-file .env.example up --build -d
docker compose --env-file .env.example ps
```

Open [the workbench](http://127.0.0.1:4200). The API listens on local port 8080. The current UI is German. The following shared accounts are intentionally **local demo credentials**, not production identities.

| Username | Password | Responsibility |
|---|---|---|
| planner | local-planner-demo | Import data and calculate proposals |
| approver | local-approver-demo | Manage suppliers, approve/reject, retry transfers |
| warehouse | local-warehouse-demo | Book and correct goods receipts |
| auditor | local-auditor-demo | Read and inspect audit history |

### Five-minute interview walkthrough

1. Sign in as planner. Load the sample data (**Demodaten laden**) and calculate a proposal (**Vorschlag berechnen**). Explain the forecast, holdout error and order calculation.
2. Switch to approver. Review offers, ask the optional AI assistant why demand exceeds stock, verify the ERP facts, then approve the order.
3. Refresh the proposal and inspect the external reference and audit trail. The default partner sandbox does not create a real purchase order.
4. For the inventory-rich example (**Beschaffungsbeispiel laden**), demonstrate why eligible inbound stock changes the order quantity. Switch to warehouse and inspect receipts.
5. Open the dashboard and review risks, values and decision history.

For Germany-specific supplier, ingredient planning, and optional AI scenarios, see the [detailed German guide](README.de.md). To connect your own local ERPNext demo company, use the [separate setup instructions](docs/erpnext-integration.md); no credentials are required for the default sandbox.

To stop the stack (retains named volumes):

```bash
docker compose --env-file .env.example down
```

Change host ports with environment variables such as `WEB_PORT=4201 ERP_PORT=8081` if conflicts occur. Keep your own credentials in an ignored configuration or a local secret file, never in the repository.

## Verification and evidence

- [GitHub Actions](https://github.com/ridalo99/supplychain-ai/actions) runs automated Java, forecast, HTTP acceptance, browser and failure-recovery checks.
- [ERPNext integration test record](docs/erpnext-testprotokoll.md): a local installation of ERPNext 15.129.5 accepted a synthetic 303-unit industrial order as a draft; it was read back and repeated approval did not create duplicates. The recorded run reports 25 passing Java tests, including contract tests, and documents five passing PostgreSQL integration tests.
- [AI evidence and portfolio notes](docs/portfolio.md): optional NVIDIA Nemotron 3.5 Lightning was exercised against a synthetic order proposal. The multi-step orchestration has a fixed order; it is not an autonomous agent system.
- [Forecast tests](forecast/test_app.py) and [forecast methodology](#forecasting-methodology): model selection uses only past data; evaluation is separate from the selection window.
- [Acceptance scenarios](demo/e2e.py), [procurement tests](demo/procurement.py), [recovery tests](demo/recovery.py), and the [browser suite](web) cover normal and failure paths. See the [test protocol](docs/testprotokoll.md) for historical results.

To run the main checks locally, with the Compose stack running:

```bash
docker compose --env-file .env.example exec -T forecast python -m pytest -q -p no:cacheprovider
python3 demo/e2e.py
cd web && npm ci && npx playwright install chromium && npm run test:e2e
```

The inventory acceptance and recovery tests need isolated, freshly migrated test state (see [German guide](README.de.md#prüfungen)). For Java and PostgreSQL integration tests on a machine with Java 21, Maven and Docker:

```bash
mvn -B -f erp/pom.xml -Ppostgres-it clean verify
```

[JaCoCo coverage guide](docs/java-coverage.md): Java line and branch coverage is generated under `erp/target/site/jacoco/`; CI uploads it as `java-jacoco-report`. The first measured baseline is documented in that guide (44.78% line coverage and 34.83% branch coverage from a successful Java CI run). These figures are a starting point for further testing, not a quality threshold.

### Forecasting methodology

The forecast service accepts 28–366 days of ordered, consecutive daily demand and a 1–28-day horizon. The older of the final two seven-day windows is used to choose between seasonal-naive and linear trend with weekday effects. The last seven days provide an independent chronological test of the selected model and baseline. The operational forecast then uses the complete history available on the forecast date. MAE reports error in units; WAPE reports error relative to actual demand (undefined when total actual demand is zero). No commercial accuracy or savings claims are made from synthetic data. See the [reproducible ML benchmarks](docs/ml-benchmarks.md) for additional evaluation evidence.

## Scope and limitations

This is a **locally reproducible portfolio demonstration**, not production procurement software. The data are synthetic. The recorded ERP acceptance proves a local industrial draft integration, not supplier transmission or production operation. Gastronomy draft export exists in code when ERPNext is configured; it requires manual approval and export, and has not been demonstrated by the recorded industrial acceptance. No automatic alternate-supplier ordering or reverse synchronization from ERPNext is claimed.

The model can misinterpret data; the displayed ERP facts remain authoritative. External model use is opt-in and may send the question, selected business facts and limited context to the configured endpoint. Do not send sensitive data. The local demo uses shared HTTP Basic identities; individual identities, OIDC/TLS, secret management, dependency maintenance, security review, monitoring and a restricted public demo require additional work. Vector RAG, dynamic autonomous agents, and real POS integration remain roadmap items.

[Technical decisions and trade-offs](docs/technical-decisions.md) · [Public-demo deployment plan](docs/public-demo.md) · [Changelog](CHANGELOG.md) · [ERPNext acceptance](docs/erpnext-testprotokoll.md) · [Detailed German documentation](README.de.md)

**Author:** [Rida El Mardi](https://github.com/ridalo99) · B.Sc. Computer Science, TU Dortmund · Independent project.
