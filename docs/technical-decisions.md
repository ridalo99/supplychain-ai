# Engineering decisions, evidence and limitations

[Back to README](../README.md) · [Architecture](architecture.md) · [Original architecture decision records](adrs.md)

This summary explains decisions a candidate can discuss in a technical interview. It describes the implemented demo rather than aspirational enterprise infrastructure.

| Decision | Why | Consequence / next step |
|---|---|---|
| Modular monolith for procurement | Approval, audit and outbound intent need a single local database transaction; module boundaries are visible in packages | Deploying a monolith is simpler, but scaling independently or introducing multiple consumers needs evidence and stronger operational controls |
| Python as a separate forecast service | Forecast computation has a clear HTTP contract and independent validation/tests; Python can evolve without rewriting business rules | Forecast failures must be handled at the application boundary; the service cannot write ERP state |
| Time-ordered model comparison | Demand prediction must avoid using future test data in model selection; a simple seasonal baseline is an honest reference | One independent seven-day window per import is insufficient for claims of production forecast accuracy; evaluate multiple origins and article segments |
| PostgreSQL/Flyway + explicit SQL | Constraints, schema evolution, locking and transactional behavior are inspectable | Schema migrations require review; demo data and pricing do not represent accounting records |
| Transactional outbox and stable external IDs | An approval is durable even if the partner is unavailable, and a lost response must not create another order | The current HTTP polling worker holds a lock for a bounded request; real partner delivery requires contractual uniqueness, reconciliation and monitoring |
| Configurable ERP gateway | Domain logic remains the same across the stub and ERPNext adapter | ERPNext mapping and draft defaults must be validated; SENT denotes confirmed draft, not a supplier order; no reverse status sync |
| Backend-controlled access and human approval | A model's answer is not permission to change stock or commit money | Demo users are shared Basic identities; real individual identities, OIDC, TLS and a reviewed separation of duties are prerequisites for production |
| Read-only tools, grounded ERP facts and fixed analysis sequence | Expose useful context while limiting model influence; preserve deterministic calculations even on model failure | Numeric and wording filters are not semantic guarantees; no autonomous agents, vector retrieval or enterprise LLM evaluation are claimed |
| Explicit optional external calls | Models can operate locally; cloud use and supplier lookups should not happen without the relevant user action | External APIs can receive context/business data within the configured workflow; a production system needs privacy controls and usage management |

## Evidence versus roadmap

| Status | Evidence |
|---|---|
| Implemented | Industrial forecasting and procurement, role-based approvals, inventory, receipts/corrections, audit, HTTP partner adapter, dashboard, ingredient reviews, supplier directory and read-only assistance. See [source architecture](architecture.md). |
| Tested in an actual local ERPNext instance | ERPNext 15.129.5 industrial purchase draft, 303 synthetic units; read-back and duplicate prevention verified in the [test record](erpnext-testprotokoll.md). |
| Optional model tested | NVIDIA Nemotron 3.5 Lightning was exercised with a synthetic order in the [portfolio notes](portfolio.md). Fixed multi-step analysis is not a dynamic autonomous multi-agent system. |
| Implemented but separate from recorded industrial acceptance | Manual ERPNext export of approved café/pizzeria ingredient shortages, only when mapped and configured. No claim that the recorded industrial run tested gastronomy export. |
| Not delivered to production | Public cloud hosting, real POS feed, commercial ERP operations, production SLA, real savings, vector RAG, OIDC, individual approval identities and automatic alternate-supplier order selection. |

## Next engineering milestones

1. **Production-like evidence:** repeat the forecast evaluation across multiple origins and a representative dataset; explicitly document assumptions, forecast errors and baselines.
2. **Observability and resilience:** health monitoring, metrics, recovery runbooks, reconciliation of external document changes, and narrowly scoped failure tests.
3. **Security:** individual identities, role review, TLS, secret storage, maintained dependencies, safe handling of external model data and authorization tests before any public deployment.
4. **Integrations:** real POS ingestion in a controlled environment and a proper supplier selection/recalculation/reapproval workflow.
5. **Public demonstration:** use synthetic data, minimal privileges and restricted actions; a static presentation or read-only demo is preferable until the production controls above are in place.

## Interview prompts

- Explain the duplicate-order problem when a partner accepts a request but the HTTP response is lost. Where does uniqueness need to be enforced?
- Explain why the two holdout windows are distinct and why WAPE is undefined when actual volume is zero.
- Explain how concurrent approval and receipt changes are reflected in the next inventory position.
- Show a role restriction at the API boundary, rather than relying on a hidden frontend action.
- Explain why supplier comparisons and AI advice must not modify the approved order.
