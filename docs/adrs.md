# Architecture Decision Records

| ADR | Status | Entscheidung und Konsequenz |
|---|---|---|
| 001 | Angenommen | Modularer Spring-Boot-Monolith mit einer PostgreSQL-Datenbank. Freigabe, Outbox und Audit teilen eine lokale Transaktion. Modulgrenzen bleiben fachlich. Eine Extraktion braucht messbaren Skalierungs- oder Betriebsbedarf. |
| 002 | Angenommen | Forecast als separater FastAPI-Dienst. Python und ERP teilen einen HTTP-Vertrag. Der Dienst besitzt keine Schreibrechte im ERP. Timeouts gehören in den Client. |
| 003 | Angenommen | Versionierte Flyway-Migrationen und JDBC für die erste Scheibe. Transaktionssperren und Constraints sind damit direkt sichtbar. Historische Migrationen bleiben unveränderlich. |
| 004 | Angenommen | Outbox mit HTTP-Poller für die erste Scheibe. Die externe Integration muss idempotent sein. Die frühe Lösung hat einen Worker pro ERP-Prozess und sperrt die Outbox-Zeile während des begrenzten HTTP-Aufrufs. RabbitMQ folgt, wenn mehrere Abnehmer oder entkoppelte Zustelllast anstehen. |
| 005 | Angenommen | Statische, per Compose gesetzte Demo-Zugangsdaten für die isolierte lokale API. Keycloak OIDC mit Authorization Code und PKCE für Angular ist Phase C. Externe Freigaben erhalten später getrennte Personenidentitäten und gegebenenfalls Vier-Augen-Regeln. |
| 006 | Angenommen | Linearer Trend mit Wochentagsprofil gegen saisonal-naive Baseline. Die vorletzte Woche entscheidet die Auswahl anhand von MAE. Die letzte Woche evaluiert das gewählte Modell und die Baseline anhand von MAE und WAPE. Die operative Prognose nutzt anschließend alle Importtage. Rolling-Origin und segmentierte Qualitätsgrenzen folgen vor einer produktiven Pilotierung. |
| 007 | Vorgeschlagen | RAG nutzt pgvector mit ACL-Filterung. Tool Calling liefert überprüfbare Fakten, während die ERP-Domäne Menge, Status und Freigabe kontrolliert. |
| 008 | Angenommen | Externes ERP über REST-Port und ausführbare idempotente Sandbox. Echte Partnerverträge können zusätzliche Statusabfragen und manuelle Reconciliation erfordern. n8n folgt als Adapter außerhalb der Transaktion. |

Die erste lauffähige Scheibe wurde mit Spring Boot 3.5.16 umgesetzt. Diese Version ist laut Hersteller die letzte Ausgabe mit OSS-Support in der 3.5-Linie. Ein Wechsel auf eine gepflegte Linie gehört vor eine extern erreichbare Bereitstellung. [Spring-Boot-Release-Hinweis](https://spring.io/blog/2026/06/25/spring-boot-3-5-16-available-now/)
