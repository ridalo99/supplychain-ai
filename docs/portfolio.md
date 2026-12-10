# SupplyChain AI im Bewerbungsportfolio

## Fünf Minuten für die Live-Demo

1. **Ausgangslage** – Ein Artikel könnte vor dem Eintreffen neuer Ware knapp werden. Als Disposition die vorbereitete Absatzreihe laden und den Vorschlag berechnen.
2. **Entscheidung** – Bestand, Forecast-Horizont, Bestellmenge und den Vergleich zur Baseline zeigen. Die Menge aus den angezeigten Werten herleiten.
3. **Kontrolle** – Zur Einkaufsrolle wechseln, den Vorgang freigeben und zeigen, wer die Freigabe erteilt hat.
4. **Integration** – Externe Bestellreferenz und Audit öffnen. Erklären, wie die stabile Bestell-ID bei einer verlorenen Partnerantwort wirkt.
5. **Qualität** – Testprotokoll und CI-Workflow öffnen. Den Unterschied zwischen einer echten Rollenprüfung im Backend und einer ausgeblendeten Aktion im Browser erläutern.

## Belege nach Einstiegsrolle

| Rolle | Zeigbarer Projektbeleg | Gesprächspunkt |
|---|---|---|
| Java / Backend | Spring Boot, PostgreSQL, Flyway, JUnit, Outbox und Audit | Transaktionsgrenzen, konkurrierende Freigaben und Datenbank-Constraints |
| Angular / Fullstack | Responsiver Arbeitsplatz, typisierte API, Rollenwechsel und Fehlerzustände | Wie der Browser den Prozessstatus vom ERP bezieht und Fehler sichtbar macht |
| ERP / IT-Consulting | Durchgängiger Beschaffungsvorgang, Prozess- und Datenmodell | Regeln für Fehlmengen, Rollen und Partnerverantwortung aus Fachanforderungen ableiten |
| Data Engineering | Validierte Zeitreihe, Datenlückenprüfung, Import-Idempotenz und persistierte Prognose-Evidenz | Duplikate, explizite Nullabsätze und Herkunft der Eingabedaten |
| ML / AI Engineering | Python-Service, saisonale Baseline und zeitbasierter Holdout | Datenleckage vermeiden und entscheiden, wann ein einfaches Modell vorzuziehen ist |
| Systemintegration | REST-Sandbox, Wiederholungen, stabile externe Referenz und Audit | Zustellgarantien bei Timeout nach erfolgreicher Annahme |
| DevOps | Compose, versionierte Datenbankmigration und GitHub-Actions-Workflow | Lokale Reproduzierbarkeit, sichere Konfiguration und Fehlerdiagnose |
| QA | JUnit, pytest, API- und Playwright-Szenarien | Von fachlichen Akzeptanzkriterien zu prüfbaren Normal-, Fehler- und Konkurrenzfällen |

## Formulierung für den Lebenslauf

**SupplyChain AI | Eigenprojekt**  
Entwickelte einen durchgängigen Beschaffungsworkflow mit Java 21, Spring Boot, Angular, FastAPI und PostgreSQL. Implementierte zeitbasierte Bedarfsprognose, rollenbasierte Freigaben und wiederholbare ERP-Übertragung per Transactional Outbox. Prüfte Geschäftsregeln und Integration auf Unit-, API- und Browserebene mit JUnit, pytest und Playwright.

Für eine Cloud-Bewerbung den lokalen Betrieb und die CI-Konfiguration belegen. Die aktuelle Wissensbasis nutzt Volltextsuche, rollenbasierte Quellen und einen lokalen Assistenten. Cloud-Deployment, OIDC und der Ausbau um Vektorsuche bleiben geplant.

## KI-Ausbau für das Portfolio 2027

| Priorität | Geplanter Ausbau | Prüfnachweis |
|---|---|---|
| 1 | Automatische Evaluation von Quellen und Tool-Aufrufen | Versionierte Fragen mit Sollquelle, fehlender Antwort und Rollenfällen. Die CI erkennt Änderungen an Quellenauswahl und Berechtigungen. |
| 2 | Erklärbare Anomalieerkennung im Einkauf | Markierte Testfälle für ungewöhnliche Preise oder Mengen. Precision und Recall im Vergleich zu einer einfachen Regel dokumentieren. Jeder Hinweis zeigt den auslösenden Wert und seine Vergleichsbasis. |
| 3 | Angebots-PDFs als prüfbare Entwürfe | Artikel, Preis, Währung und Lieferzeit mit Seite und Originalstelle extrahieren. Mitarbeitende prüfen die Felder vor der Übernahme. Feldgenauigkeit auf markierten synthetischen Angeboten messen. |
| 4 | Was-wäre-wenn-Vergleich für Engpässe | Der Lieferverzug-Check vergleicht Termin, Fehlmenge und rechtzeitiges Vergleichsangebot. Weitere Szenarien können auf der fachlichen Berechnung aufbauen. |

Für den ersten Schritt dienen die getrennte Bewertung von Trefferrelevanz und Belegtreue sowie die Dokumentation der Modellgrenzen als Orientierung. [MLflow zur RAG-Evaluation](https://mlflow.org/rag-evaluation) · [NIST AI RMF für generative KI](https://www.nist.gov/publications/artificial-intelligence-risk-management-framework-generative-artificial-intelligence)

## Portfolio-Etappen

1. Umgesetzt. Lieferscheinnummer und Korrekturbuchung als nachvollziehbare Gegenbewegung mit Begründung.
2. PostgreSQL-Integrationstests für Rollback und konkurrierende Buchungen sowie abrufbare GitHub-Actions-Testberichte.
3. Engpassübersicht über die Artikel mit Datum, Fehlmenge und Verweis auf die Bestandsposition.
4. Echter ERP-Adapter mit externer Belegnummer und geprüftem Wiederanlauf nach Timeout.
5. Vergleich der Assistentenantworten und Quellen mit einem versionierten Satz von Referenzfragen.
