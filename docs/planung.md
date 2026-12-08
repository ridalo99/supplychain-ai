# SupplyChain AI – Fach- und Architekturkonzept

## 1. Fachliche Anforderungen

Ziel ist eine nachvollziehbare Beschaffung bei prognostizierten Fehlmengen. Der Disponent importiert abgeschlossene Verkaufstage und prüft Vorschläge. Der Einkauf genehmigt oder verwirft. Der Integrationsdienst überträgt genehmigte Bestellungen. Revision und Betrieb verfolgen Entscheidungen und Fehler anhand stabiler IDs.

| Modul | Fachliches Verhalten | Abhängigkeiten und Regeln |
|---|---|---|
| Produkte | SKU, Einheit, Status, Bezugslieferant und Lieferzeit pflegen | SKU eindeutig, historische Belege behalten ihre Referenzen |
| Lager | Zugang, Abgang und Korrektur als Bewegungen buchen | Buchung und Saldo atomar, keine negativen Bestände ohne explizite Regel |
| Kunden | Kundenstamm und Adressen pflegen | Referenzierte Kunden deaktivieren, PII rollenbasiert beschränken |
| Lieferanten | Stammdaten, Lieferzeiten und Mindestmengen pflegen | Einkaufsvorschlag benötigt einen aktiven Bezugslieferanten |
| Kundenbestellungen | Bestätigen, reservieren, ausliefern und stornieren | Reservierung und Bestandsabgang sind getrennte Buchungen |
| Einkaufsbestellungen | Genehmigte Vorschläge übertragen, Wareneingang zuordnen | Externe Referenz eindeutig, Übertragung wiederholbar |
| Rechnungen | Rechnung aus Lieferungen erzeugen und Korrektur erfassen | Dezimalbeträge, Währung und Steuersatz am Beleg konservieren |
| Freigaben | Entscheidung mit Akteur, Zeitpunkt und Begründung speichern | Rollen serverseitig prüfen, Version gegen parallele Änderungen absichern |
| Forecast | Tagesbedarf je SKU und Lager prognostizieren | Cutoff, Modellversion, Horizont und Datenqualität festhalten |
| Import | Quelle validieren, Duplikate erkennen und Import atomar persistieren | Fehlende Tage sind unbekannt. Nullabsatz ist ein expliziter Wert |
| Assistent | Vorschlag erklären, zulässige Dokumente zitieren, lesende Tools nutzen | ERP berechnet Mengen und prüft Berechtigungen bei jedem Tool-Aufruf |
| Externe Integration | Bestellungen übertragen und externe Referenz speichern | Stabile Idempotenz-ID, begrenzte Retries, Fehler zur Klärung sichtbar |
| Reporting | Fehlmengen, offene Freigaben und Übertragungsstatus zeigen | Kennzahlen mit Zeitraum und Definition anzeigen |
| Rollen | Planung, Einkauf, Revision und Betrieb zuweisen | Keycloak OIDC im Zielbild, Least Privilege |
| Audit und Betrieb | Entscheidungen, Zustandswechsel und Fehler korrelieren | Keine Secrets in Logs. Zugriff auf Audit beschränken |

Fachliche Annahmen für die erste Scheibe sind ein Lager, ein Bezugslieferant je SKU, Tagesmengen in ganzen Stück und vollständige Tagesreihen. Offene Zugänge, Reservierungen, Mindestlose und Puffer sind Folgearbeit. Vor Produktivnutzung sind Freigabelimits, Aufbewahrung, Cutoff-Zeitzone, Stammdatenhoheit und Partner-SLA mit dem Fachbereich festzulegen.

## 2. Architektur

```mermaid
flowchart LR
  U[Disposition und Einkauf] --> A[Angular]
  A --> J[Spring Boot ERP]
  A --> K[Keycloak]
  J --> P[(PostgreSQL / Flyway)]
  J --> M[FastAPI Forecast]
  J --> X[Externe ERP REST API]
  J -. Outbox im Zielbild .-> R[RabbitMQ]
  R -.-> N[n8n]
  M -. RAG im Zielbild .-> V[(pgvector)]
```

```mermaid
sequenceDiagram
  actor D as Disposition
  actor B as Einkauf
  participant E as ERP
  participant M as Forecast
  participant P as PostgreSQL
  participant X as Externes ERP
  D->>E: Tagesabsatz importieren
  E->>P: Import mit eindeutiger ID speichern
  D->>E: Vorschlag berechnen
  E->>M: Reihe und Lieferhorizont senden
  M-->>E: Prognose und Holdout-Metriken
  E->>P: Vorschlag speichern
  B->>E: Vorschlag freigeben
  E->>P: Status, Audit und Outbox atomar speichern
  loop Bis quittiert oder Versuchslimit
    E->>X: Bestellung mit stabiler Idempotenz-ID
    X-->>E: Externe Referenz
  end
  E->>P: Referenz und Audit speichern
```

## 3. Domänenmodell und Datenbank

```mermaid
erDiagram
  PRODUCT ||--o{ SALES_IMPORT : receives
  SALES_IMPORT ||--o| PROPOSAL : supports
  PROPOSAL ||--o| OUTBOX : schedules
  PROPOSAL ||--o{ AUDIT : records
  PRODUCT ||--o{ STOCK_MOVEMENT : tracks
  CUSTOMER ||--o{ SALES_ORDER : places
  SUPPLIER ||--o{ PURCHASE_ORDER : receives
  PROPOSAL ||--o| PURCHASE_ORDER : authorizes
  SALES_ORDER ||--o{ INVOICE : bills
```

Der [Datenbankentwurf](datenmodell.md) spezifiziert die Zielrelationen. Das ausführbare Schema steht in der Flyway-Migration. Die erste Scheibe speichert Verkaufsdaten als unveränderlichen JSONB-Snapshot. Der Vorschlag bindet die Forecast-Evidenz und die Menge dauerhaft. Die Outbox verwendet die Vorschlags-ID als externe Bestell-ID. Im Ausbau erhalten Verkaufszeilen den Schlüssel Quelle/SKU/Lager/Tag, Bestände den Schlüssel SKU/Lager und Bewegungen die eindeutige Referenz Quelle/Beleg/Position. Bestellungen und Rechnungen erhalten Kopf/Positionen, Fremdschlüssel, Belegnummer und Statusversion. Freigabe und Audit referenzieren das betroffene Aggregat und die Aktion. Dokumentsegmente erhalten Quellversion, ACL und Embedding-Modellversion. Der Reporting-Zugriff erfolgt über Lesemodelle.

## 4. Repository

- `erp/` enthält den Java-Kern, die Flyway-Migration und JUnit-Tests.
- `forecast/` enthält FastAPI, zeitbasierte Evaluation und pytest.
- `demo/` enthält synthetische Eingaben und den API-End-to-End-Test.
- `docs/` enthält Planung, ADRs und Testprotokoll.
- `web/` enthält Angular und Playwright, `.github/workflows/` enthält CI. `integrations/` ist der Zielort für Adapter-Workflows.

## 5. Architekturentscheidungen

Siehe [ADRs](adrs.md).

## 6. Priorisierter Backlog und 7. MVP-Plan

| Priorität | Lieferabschnitt | Fertig wenn |
|---|---|---|
| P0 | A – Import, Forecast, berechneter Vorschlag | Historie validiert, Replay stabil, Menge mit Evidenz sichtbar |
| P0 | B – Freigabe, Outbox, REST und Audit | Rollenprüfung, Doppelaufruf und externer Replay geprüft |
| P1 | C1 – Angular, CI und Browser-Tests | Disposition und Einkauf bedienen den bestehenden Ablauf im Browser |
| P1 | C2 – Keycloak | Angular nutzt OIDC mit PKCE, APIs prüfen JWTs und Rollen |
| P1 | D – Bewegungen, Reservierungen, Lieferanten und offene Zugänge | Vorschlag basiert auf verfügbarer Bestandsposition und lieferantenspezifischer Regel |
| P2 | E – RabbitMQ, n8n und Partneradapter | Broker-Bestätigung, Duplikate und Partnerfehler reproduzierbar |
| P2 | F – RAG und Tool Calling | Berechtigte Dokumente, Belege und sichere lesende Tools evaluiert |
| P2 | G – Kundenaufträge, Einkauf, Rechnung, Reporting | Statusübergänge und Belegkorrekturen getestet |
| P3 | H – Azure, Terraform, Kubernetes, OpenTelemetry | Einführung je Technologie durch gemessenen Bedarf begründet |

A und B bilden den technischen MVP. Der Portfolio-MVP ergänzt C. Phase C beginnt, sobald der API-Prozess reproduzierbar läuft.

## 8. Messbare Akzeptanzkriterien

- AK1 – 28 bis 366 lückenlose abgeschlossene Tage sind zulässig. Ein Tagesduplikat, eine Lücke, eine negative Menge oder ein nicht abgeschlossener Tag ergibt HTTP 400. Dieselbe Import-ID liefert bei identischen Daten denselben Import und bei abweichenden Daten HTTP 409.
- AK2 – Jede Modellantwort enthält Prognose, Cutoff und zwei getrennte Sieben-Tage-Fenster. Die ältere Woche entscheidet anhand des MAE, bei Gleichstand gewinnt die Baseline. Auf der jüngeren Woche werden MAE und WAPE für das gewählte Modell und die Baseline erhoben. Bei null Ist-Volumen ist WAPE undefiniert.
- AK3 – Vorschlag = aufgerundeter Lieferzeitbedarf abzüglich vorhandenem Bestand, mindestens null. Ein Vorschlag von null ist nicht freigabefähig. Wiederholte Berechnung für dieselbe Import-ID erzeugt maximal einen gespeicherten Vorschlag.
- AK4 – Planung erhält HTTP 403 auf der Freigabe. Zwei Freigaben erzeugen höchstens einen Outbox-Datensatz und einen Freigabe-Auditeintrag.
- AK5 – Die Sandbox quittiert dieselbe Bestell-ID mit derselben externen Referenz, auch nach Neustart mit intaktem Volume. Fehler bleiben sichtbar, nach fünf fehlgeschlagenen Versuchen endet die automatische Zustellung.
- AK6 – Der API-Test verfolgt Import, Evidenz, Fehlmenge, Freigabe, externe Referenz und Audit. Teststatus und Umgebungsgrenzen stehen im Testprotokoll.
- AK7 – Phase C1 demonstriert bei 375 und 1440 Pixeln einen vollständigen Rollenwechsel und Bestellablauf im Browser, einschließlich Fehlerzustand und Tastaturbedienung mit lokalen Demo-Konten. OIDC folgt in C2.
- AK8 – Vor einer produktiven Pilotierung werden auf einem zeitlich späteren Datensatz WAPE, MAE und Bias je SKU-Segment dokumentiert. Bei null Ist-Summe bleibt WAPE undefiniert. Erfolg bedeutet Verbesserung gegenüber der vorab festgelegten Baseline und keine Verschlechterung des vereinbarten Servicelevels im Bestands-Backtest.

## 9. Teststrategie

JUnit prüft Mengenlogik. pytest prüft Zeittrennung, Modellwahl und HTTP-Vertrag. Compose prüft reale Prozesse, Flyway und PostgreSQL; Testcontainers soll als nächstes Race Conditions, Rollback und Retry mit realem PostgreSQL im CI isolieren. Fehlerfälle umfassen Formatfehler, konkurrierende Freigaben, Transport-Timeout nach Annahme und fachliche 4xx. Playwright prüft in C zwei Browser-Sitzungen mit OIDC. Später kommen Lieferanten-Vertragstests, RAG-Evaluierung mit ACL-Fällen und Performance-Tests hinzu. Pro Phase werden vorhandene Tests wiederholt und tatsächliche Ergebnisse protokolliert.

## 10. Lernleitfaden

1. Zeichne die Transaktionsgrenze um Freigabe, Outbox und Audit. Erkläre das Fehlerfenster zwischen externer Quittung und lokaler Speicherung und warum eine stabile externe ID es beherrschbar macht.
2. Erzeuge eine Lücke im Import und verwende danach dieselbe Import-ID mit anderer Payload. Erkläre den Unterschied zwischen Validierung, natürlichem Schlüssel und Idempotenz.
3. Verändere die letzten sieben Tage im Forecast-Datensatz. Erkläre im Interview, welche Werte beim Modelltraining sichtbar waren, wieso die Baseline mitläuft und weshalb die Modellauswahl einen weiteren unabhängigen Testschnitt benötigt.
4. Überführe Demo-Rollen in Keycloak. Zeige den Unterschied zwischen Anmeldung, JWT-Prüfung und fachlicher Autorisierung. Erkläre im Interview, weshalb ein ausgeblendeter Button keinen API-Schutz bietet.
5. Erzwinge einen verlorenen Partner-Response. Verfolge Bestell-ID, Versuch und externe Referenz. Besprich, wie Publisher Confirms und idempotente Consumer dieselbe Fehlerklasse bei RabbitMQ behandeln.
6. Ergänze einen genehmigten RAG-Quellenbestand und ein lesendes Tool. Demonstriere, wie Quellenzugriff und ERP-Berechtigung unabhängig vom Modell erzwungen werden.

## Betriebs- und Qualitätsziele

| Bereich | Ziel und Abnahme |
|---|---|
| Konsistenz | Unveränderliche Import- und Prognose-Evidenz, Datenbank-Constraints, keine externe Übertragung ohne persistierte Freigabe |
| Verfügbarkeit | Import bleibt bei Ausfall des Forecast-Dienstes möglich. Vorschlag kann nach Wiederherstellung mit derselben ID erneut angefordert werden |
| Nachvollziehbarkeit | Einkauf erkennt anhand Vorschlags-ID, menschlichem Akteur, Zeit und externer Belegreferenz die Zustellung. Betrieb kann Zustellfehler und Wiederholungen dem Vorgang zuordnen |
| Leistung im Pilot | Zielwert p95 unter 2 s für einen Forecast für eine SKU und höchstens 366 Tage bei 10 parallelen Requests. Messung mit beschriebener Last und Referenzumgebung |
| Datensicherheit | Secrets aus der Laufzeitumgebung lokal, in einem Secret Store im Deployment. Private Netze für interne Dienste. TLS, OIDC und rollenbasierte Autorisierung vor Freigabe eines externen Zugangs |
| Betrieb | Vor Pilotierung Alarm bei ältestem wartenden Outbox-Eintrag über 5 min, Sicherung und Restore mit gemessenen Wiederherstellungszeiten, Verfahren zur manuellen Klärung terminaler Partnerfehler |
| Datenpipelines | Quellenherkunft, Prüfregeln, Dubletten und verworfene Zeilen auswertbar. Im MVP validiert ein fehlerhafter Datensatz als fehlgeschlagener Gesamtimport. Folgephase ergänzt Staging und zeilenbezogene Fehlerberichte |
| UX | Einkauf erkennt Berechnungsgrundlage, Forecast-Cutoff und Übertragungszustand. Fehler bleiben dem aktiven Vorgang zugeordnet. Tastaturbedienung und responsive Darstellung sind Teil der Browser-Abnahme |

Der Disponent demonstriert im MVP zuerst eine fehlerhafte Datei, danach einen korrekten Import mit Fehlmenge. Der Einkaufsnutzer übernimmt die Freigabe und wartet auf die externe Referenz. Das Review endet mit dem Audit und einem Testszenario, in dem der Partner zwischenzeitlich ausfällt.

## Fachliche Ablaufvarianten und Zuständigkeit

| Situation | Fachliche Reaktion | Verantwortlich |
|---|---|---|
| Import enthält eine Lücke, eine ungültige Zeile oder einen unbekannten Artikel | Der Auftrag bleibt ohne neue persistierte Importdaten. Die Disposition korrigiert die Quelle und stellt erneut zu | Disposition |
| Historie vollständig, Forecast-Dienst vorübergehend nicht verfügbar | Import bleibt gültig. Disposition kann den Forecast erneut anfordern | Disposition und Betrieb |
| Prognosebedarf liegt im Bestand | Vorschlag dokumentiert Bedarf und Menge null. Einkauf löst dafür keinen Auftrag aus | Disposition |
| Fehlmenge vorhanden, Einkauf lehnt ab | In der Zielstufe bleiben Grund, Person und Vorschlagsversion dauerhaft am Vorgang | Einkauf |
| Ware wurde zwischen Vorschlag und Genehmigung gebucht | In der Zielstufe wird die Bestandsposition erneut geprüft und bei Abweichung ein neuer Vorschlag vorgelegt | Lager und Disposition |
| Externe Annahme unklar | Derselbe Schlüssel wird erneut gesendet. Bei terminalem Zustand klärt der Betrieb den Partnerstatus vor einer manuellen Wiederzustellung | Betrieb |
| Partner bestätigt Auftrag, Lieferung ist unvollständig | Einkauf sieht Restmenge. Lager bucht tatsächlich erhaltene Positionen idempotent | Einkauf und Lager |
| Prognose wird später revidiert | Bereits freigegebene Belege behalten ihre Evidenz. Neue Berechnungen erhalten eigene Versionen | Disposition |

## ADR 009 – Browserzugriff im lokalen MVP

Angular nutzt für die lokale Demo denselben Origin wie die API. Nginx liefert die statischen Dateien aus und leitet /api an den ERP-Kern weiter. Die API autorisiert Berechtigungen serverseitig. Angular hält Demo-Zugangsdaten im Arbeitsspeicher der Seite und leitet sichtbare Aktionen aus den Serverberechtigungen ab.
