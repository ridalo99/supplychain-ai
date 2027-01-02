# SupplyChain AI – ERP-Beschaffung und Prognose

[![Build, API- und Browsertests](https://github.com/ridalo99/supplychain-ai/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/ridalo99/supplychain-ai/actions/workflows/verify.yml)

Die lokale Demo bildet den Weg von der Absatzprognose bis zum Wareneingang ab. Die Disposition berechnet den Bestellbedarf. Der Einkauf pflegt Lieferanten, prüft Angebote und gibt Bestellungen frei. Die lokale Sandbox oder ERPNext bestätigt die Übergabe. Das Lager bucht Lieferungen und die Revision prüft den Verlauf.

Der optionale KI-Assistent erklärt die Mengenberechnung, vergleicht Angebote und beantwortet Rückfragen. Spring Boot berechnet die Mengen und kontrolliert die Freigabe. Die Modellwerkzeuge lesen Daten. Nur die Disposition kann per Klick im Chat eine Berechnung auslösen. Die Freigabe bleibt beim Einkauf.

[▶ 29-Sekunden-Demo (MP4)](docs/assets/supplychain-demo.mp4?raw=true) · [Lokal starten](#lokal-starten) · [Architektur](#architektur) · [Portfolio und Projektstand](docs/portfolio.md)

## Aktueller Funktionsumfang

| Bereich | Einstieg |
|---|---|
| [Dashboard](docs/dashboard.md) | Freigaben über 3, 6 oder 12 Monate vergleichen, Warnungen prüfen und Berichte exportieren |
| [KI-Chat](#seitenübergreifender-ki-chat) | Mehrere Datenquellen abfragen, Gespräche auf Wunsch speichern und Bestellvorschläge vorbereiten |
| [Café und Pizzeria](docs/gastronomie-zutaten.md) | Filialbestände übernehmen, Rezeptbedarf berechnen und Zutatenpreise pflegen |
| [Lieferantensuche](#angebotssuche-und-auswertung) | Webtreffer prüfen, Angebotstext auswerten und Anfragen vorbereiten |
| [ERPNext](docs/erpnext-integration.md) | Freigegebene Bestellungen als Entwurf übergeben und die Referenz prüfen |

## Demo

Die Demo zeigt fünf Ansichten aus der lokal laufenden App und nutzt synthetische Daten. Der Beispielvorschlag zeigt **303 Stück**: 348 Stück prognostizierter Bedarf minus 45 Stück Bestand. Die Erklärung im Video läuft ohne Modellinterpretation. Nach der Freigabe durch den Einkauf liefert die lokale Partnersandbox eine ERP-Referenz.

[![Prognosepanel mit historischen Tageswerten und 303 Stück Bestellmenge](docs/assets/prognose-demo.png)](docs/assets/supplychain-demo.mp4?raw=true)

## Lokal starten

**Voraussetzungen:** Git und laufendes Docker mit Compose v2 (z. B. Docker Desktop). Für den ersten Build ist Internetzugriff nötig. Ollama ist optional.

```sh
git clone https://github.com/ridalo99/supplychain-ai.git
cd supplychain-ai
docker compose --env-file .env.example up --build -d
docker compose --env-file .env.example ps
```

Die [Beschaffungsoberfläche](http://127.0.0.1:4200) läuft lokal auf Port 4200. Falls 4200 oder 8080 belegt ist, starte z. B. mit `WEB_PORT=4201 ERP_PORT=8081 docker compose --env-file .env.example up -d` (macOS/Linux) und öffne Port 4201.

| Demo-Konto | Passwort | Aufgabe |
|---|---|---|
| `planner` | `local-planner-demo` | Absatzdaten importieren und Vorschläge berechnen |
| `approver` | `local-approver-demo` | Vorschlag freigeben, begründet ablehnen oder Zustellung wiederholen |
| `warehouse` | `local-warehouse-demo` | Wareneingänge buchen |
| `auditor` | `local-auditor-demo` | Vorgänge, Audit und Ablehnungsgründe lesen |

Unter **Standard-Demo-Zugangsdaten** füllt die Rollenwahl die öffentlichen Beispielwerte aus. Bei eigener Konfiguration das Passwort selbst eintragen.

1. Als `planner` anmelden, **Demodaten laden** oder **Übungsdatei laden** wählen und den **Vorschlag berechnen**.
2. Historischen Absatz, Testzeitraum und tägliche Prognose im Diagramm prüfen. Die Bestellrechnung zeigt, wie die prognostizierte Menge und der Bestand den Vorschlag bestimmen. Danach abmelden und als `approver` anmelden.
3. Bestellung freigeben, bei Bedarf **Aktualisieren** wählen und die externe Referenz im Vorgang prüfen.

Der [API-Vertrag](http://127.0.0.1:8080/v3/api-docs) wird vom ERP bereitgestellt. Die Demo-Zugangsdaten gelten für den lokalen Betrieb. Für eigene Werte eine ignorierte `.env` verwenden. Die Webanwendung hält Demo-Zugangsdaten im Arbeitsspeicher der Seite. Keycloak/OIDC bleibt eine separate Ausbaustufe.

Bei Startproblemen hilft `docker compose --env-file .env.example logs -f web erp db forecast partner`. Zum Stoppen: `docker compose --env-file .env.example down`. Die Demo-Daten bleiben in den Volumes gespeichert.

## Architektur

![Angular, Spring Boot und FastAPI: vom Absatzimport bis zur ERP-Quittung](docs/assets/architecture.svg)

1. **Planung:** Angular schickt Absatzdaten an Spring Boot. Java ruft FastAPI für die Prognose auf und berechnet aus Prognose und Bestandsposition die Bestellmenge.
2. **Entscheidung:** Java prüft die Rolle und schreibt Freigabe, Audit-Eintrag und Versandauftrag in einer PostgreSQL-Transaktion.
3. **Versand:** Der Dispatcher sendet per REST an die lokale Partnersandbox. Wiederholungen verwenden dieselbe Bestell-ID, sodass die Sandbox dieselbe Referenz zurückliefert, statt eine zweite Bestellung anzulegen.
4. **Erklärung:** Java liefert die ERP-Fakten. Bei Fragen zum Vorgang kann Ollama zusätzlich eine Einschätzung formulieren. Der Assistent hat keine Schreibrechte für Bestellungen.

[Planung und Architekturdetails](docs/planung.md) · [Architekturentscheidungen](docs/adrs.md) · [Testprotokoll](docs/testprotokoll.md)

## Entscheidungsoptionen und Assistenz

Die Ansicht **Vorgänge** durchsucht alle Vorschläge nach Artikel, Vorgangs-ID, Lieferant oder ERP-Referenz und zeigt bis zu 25 Treffer pro Seite. Ein Statusfilter grenzt die Ergebnisse ein. Einkauf kann einen offenen Vorschlag mit einem Pflichtgrund ablehnen. Revision sieht dieselbe Vorgangshistorie und den protokollierten Grund. Wer eine eigene `.env` verwendet, ergänzt `AUDITOR_PASSWORD`.

**KI-Assistent** oben im geöffneten Vorschlag lädt ERP-Fakten zur Bestellmenge, zum Bestand, zur Prognose und zu den Vergleichsangeboten. Für eine KI-gestützte Schwerpunktwahl kann ein lokal installiertes, toolfähiges Ollama-Modell mit `ERP_OLLAMA_MODEL` konfiguriert werden, zum Beispiel `qwen2.5:3b`. `ERP_OLLAMA_URL` steuert den Modell-Endpunkt. Compose verwendet standardmäßig `http://host.docker.internal:11434`. Das Modell wählt beim Tool-Aufruf optional einen von drei Erklärungsschwerpunkten. Java formuliert die Antwort aus den ERP-Fakten. Ohne Modell oder bei einer ungültigen Modellantwort nutzt Java die Standardreihenfolge.

### Lieferanten und Zustellungen

Unter **Lieferanten** kann der Einkauf Firmen und Kontaktdaten anlegen, bearbeiten und Konditionen pro Artikel hinterlegen. Die Preise sind Nettopreise in EUR. Änderungen an Konditionen gelten für den nächsten Abruf des Angebotsvergleichs. Eine Umbenennung aktualisiert den Bezugslieferanten im Artikelstamm. Bestehende Bestellungen bleiben unverändert. Offene Vorschläge mit einem umbenannten Bezugslieferanten müssen vor der Freigabe neu berechnet werden.

**Vorgänge → Zustellung prüfen** zeigt fehlgeschlagene, freigegebene und bereits übertragene Industrie-Bestellungen. Freigegebene Gastronomie-Vorschläge werden separat als lokale Freigaben angezeigt. Es gibt keinen externen Versand für diese Vorschläge.

### Optionaler Modellwechsel für die Beschaffungsprüfung

Ohne Schlüssel bleibt die Auswertung lokal. Für [NVIDIA Nemotron 3.5 Lightning](https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b) nur einen für den kostenlosen Testzugang eingerichteten Schlüssel verwenden. Vorher die Konditionen im eigenen Konto prüfen. Die Anwendung kann Kontingente und Abrechnung nicht überprüfen.

Für Docker Compose den Schlüssel lokal als Umgebungsvariable `ERP_NVIDIA_FREE_KEY` bereitstellen und den ERP-Dienst neu erstellen. Keine Schlüssel in Git oder die Beispieldatei schreiben. Der Einkauf oder die Disposition kann dann vor Gesprächsbeginn die NVIDIA-Option aktivieren und **Bedarf und Angebote prüfen** wählen. Je Prüfung gehen bis zu drei Anfragen mit Frage, Verlauf, Bestandsdaten, Lieferantennamen und Angebotswerten an NVIDIA. Nur dafür freigegebene Daten verwenden. Normale Einzelfragen bleiben bei der lokalen Konfiguration.

### Bedarf und Angebote prüfen

Im Industrie-Vorschlag den **KI-Assistenten** öffnen und unter **Fragen zu diesem Vorgang** auf **Bedarf und Angebote prüfen** klicken. Eine eigene Frage ist optional, etwa „Was spricht trotz des günstigeren Preises gegen das Angebot?“.

Zwei getrennte Anfragen an das gewählte Sprachmodell prüfen den Planungsstand und die Angebote. Die erste erhält Bestand, Bedarf und verfügbare Prognosefehler. Die zweite erhält bis zu drei rechtzeitige Angebote, sortiert nach Nettosumme, mit Lieferzeit und Überbestand. Die Differenz der beiden günstigsten Angebote bezieht sich auf die jeweiligen Bestellmengen. Verspätete Angebote gehen nur in die Anzahl ausgeschlossener Angebote ein.

Eine dritte Anfrage führt die ERP-Fakten und verfügbare Fachhinweise zusammen. Die KI kann irren. Maßgeblich sind die separat angezeigten ERP-Werte. Fehlt das Modell, bleiben beide Datenbereiche sichtbar. Die Prüfung löst keine Bestellung aus.

### Gesprächsverlauf

Nach einer Antwort kannst du über **Nachfragen** auf den bisherigen Austausch Bezug nehmen. Die Beschaffungsprüfung bleibt für Rückfragen aktiv. **Neues Gespräch** löscht den Verlauf und beendet diesen Modus. Das Formular hält bis zu zehn Einträge im Arbeitsspeicher. Bei einem Wechsel des Vorgangs oder Neuladen der Seite beginnt ein neues Gespräch.

Die Anwendung sendet höchstens drei vorherige Fragen mit jeweils bis zu 500 Zeichen der Antwort als Kontext zur Auswertung. Für die Richtliniensuche wird nur ein Hinweis auf die Suche übernommen. Die ERP-Daten werden pro Anfrage neu geladen. Die Konfiguration des Modell-Endpunkts gilt auch für den Gesprächskontext.

### Fragen zu diesem Vorgang

Bei laufendem Ollama und konfiguriertem `ERP_OLLAMA_MODEL` kann der Assistent ein Werkzeug für Bestellvorschlag, Wareneingang, Lieferverzug oder Richtlinien auswählen. Bei Bestellmengen, verfügbaren Wareneingängen und berechneten Szenarien erhält das Modell anschließend die Frage und die angezeigte ERP-Zusammenfassung. Diese zweite Anfrage hat keine Werkzeuge. Richtlinientexte bleiben unverändert. Für Lieferverzug die Tage im Szenarioformular bestätigen.

Probiere „Warum reicht der Bestand nicht aus?“ oder „Welche Angaben fehlen für eine Entscheidung?“. Die KI-Einschätzung steht getrennt über den Fakten. Bei Ausfall, abgeschnittener Antwort oder zusätzlichen Ziffernwerten bleibt die ERP-Antwort erhalten. Die Zahlenprüfung erkennt keine vertauschten Werte oder falschen Schlussfolgerungen. Bei einem externen Modell-Endpunkt verlassen Frage und Zusammenfassung den Rechner.

Im separaten Bereich **KI-Assistent** oben im Vorschlag kann das Modell ausschließlich das Werkzeug `get_proposal_facts` mit einem optionalen Erklärungsschwerpunkt aufrufen. Java bindet den Aufruf an den aktuell geöffneten Vorschlag. Es gibt keinen Tool-Zugriff auf Freigabe, Ablehnung, Versand oder fremde Vorgänge. Maßgeblich bleiben die sichtbaren ERP-Fakten und der gespeicherte Fachvorschlag. [Ollama Tool Calling](https://docs.ollama.com/capabilities/tool-calling)

## Forecast bewerten

Bei neuen Vorschlägen zeigt **Prognosequalität** zwei zeitlich getrennte Sieben-Tage-Fenster. Die ältere Woche entscheidet anhand des MAE zwischen dem Trendmodell und der saisonal-naiven Baseline. Für die spätere Testwoche werden das gewählte Modell und die Baseline getrennt von den Testdaten auf der bis dahin verfügbaren Historie berechnet.

- **MAE** zeigt den durchschnittlichen absoluten Fehler in Stück.
- **WAPE** teilt die Summe der absoluten Fehler durch den gesamten Ist-Absatz im Prüfzeitraum. Bei null Ist-Absatz ist WAPE undefiniert.
- Für die anschließende Beschaffungsprognose wird das gewählte Modell mit der vollständigen Importhistorie neu berechnet.

Die Auswertung umfasst einen unabhängigen Zeitschnitt je Vorschlag. Für belastbare Aussagen über viele Produkte folgen mehrere Prognosestichtage und eine Auswertung je Artikelsegment.

## Intelligent Procurement

Als Disposition **Beschaffungsbeispiel laden** und einen Vorschlag für die Kühlmittelpumpe `PMP-450` berechnen. Die Bestellrechnung zeigt, welche Mengen zum Planungshorizont angerechnet werden.

| Größe | Stück |
|---|---:|
| Aufgerundeter Prognosebedarf | 348 |
| Sicherheitsbestand | +35 |
| Reservierter Bestand | +25 |
| Physischer Bestand | −140 |
| Offene Restmenge bis 30. November 2025 | −100 |
| **Bestellmenge** | **168** |

Ein späterer Zugang über 80 Stück wird erst außerhalb dieses Horizonts erwartet. Die Daten beziehen sich auf das historische Demoszenario und zählen fällige offene Restmengen als erwartete Zugänge. Bei Freigabe wird derselbe Artikel gesperrt und die Bestandsposition erneut geprüft. Neue Zusagen für denselben Horizont können einen älteren Vorschlag veralten lassen. Nach der ERP-Quittung kann das Lager Teil- oder Volllieferungen buchen. Nur die Restmenge zählt danach als offener Zugang. Die einfache Bestellrechnung älterer Vorschläge bleibt abrufbar.

## Lieferanten vergleichen

Im **Beschaffungsbeispiel** erscheinen unter **Lieferantenvergleich** synthetische Konditionen für dieselbe Bedarfsmenge. Pro Angebot gilt die größere Menge aus Bedarf und Mindestabnahme. Sortiert wird zuerst nach Einhaltung des Lieferhorizonts, dann nach Nettogesamtpreis. Die Preise sind EUR netto ohne Fracht oder Rabatt. Das erwartete Datum ist auf den letzten Importtag bezogen.

Bei einem Bedarf von 168 Stück liegt Elbe Pumpenservice mit 2.024,40 EUR netto auf dem ersten Platz der rechtzeitigen Angebote. Baltik Versorgung hat den niedrigsten Preis, liegt mit zehn Tagen aber hinter dem Sieben-Tage-Horizont. Neckar Industriebedarf erreicht einen niedrigeren Stückpreis als Elbe, erfordert jedoch mindestens 200 Stück.

Der lesende Endpunkt `GET /api/proposals/{uuid}/suppliers` stellt dieselben Fakten für berechtigte Demo-Rollen bereit. Die Anzeige dient dem Vergleich von Konditionen. Der gespeicherte Fachvorschlag verwendet seinen Bezugslieferanten. Für einen späteren agentischen Lieferantenwechsel braucht es eine neue Berechnung und eine erneute Freigabe mit den gewählten Konditionen.

## Aktuelle Grenzen

- Der Einkauf kann Angebote pflegen und vergleichen. Ein Lieferantenwechsel direkt aus dem Vergleich mit Neuberechnung und erneuter Freigabe ist offen.
- Für Gastronomie muss der Einkauf die ERPNext-Übergabe nach der Freigabe manuell auslösen. Spätere Änderungen in ERPNext werden nicht zurückgespielt.
- Das Modell kann Zusammenhänge falsch deuten. Die Filter prüfen einzelne Zahlen und Formulierungen. Die fachliche Prüfung bleibt beim Einkauf.
- Die Anwendung ist eine lokale Demo. Für den Produktivbetrieb fehlen unter anderem individuelle Identitäten, Geheimnisverwaltung und eine Betriebsfreigabe.

## Prüfungen

Voraussetzungen für den Host sind Python 3.10+ und für die Browsertests Node 24. Bei eigenen Demo-Passwörtern müssen die Testprozesse dieselben Werte über die Umgebung erhalten.

```sh
python3 demo/e2e.py
cd web
npm ci
npx playwright install chromium
npm run test:e2e
```

Der Beschaffungstest `python3 demo/procurement.py` benötigt eine frisch migrierte, getrennte Testdatenbank. Die parallele Freigabe in diesem Test legt einen erwarteten Zugang an.

Der [GitHub-Actions-Workflow](.github/workflows/verify.yml) führt Build, JUnit, pytest, API, Browser und den Partner-Wiederanlauf bei Pushes und Pull Requests aus. Der Wiederanlauf-Test ist separat reproduzierbar. Dazu den Stack mit `docker compose --env-file .env.example -p supplychain-recovery up --build -d` starten und anschließend im Projektordner `python3 demo/recovery.py --project supplychain-recovery` ausführen. Die Partnersandbox wird dabei kurz gestoppt.

Mit `docker compose --env-file .env.example down` beendest du den Standardstack. Die Named Volumes für PostgreSQL und die Partnersandbox erhalten die Demo-Daten.

| Schritt | HTTP | Rolle |
|---|---|---|
| Import | `PUT /api/imports/{uuid}` | planner |
| Forecast und Vorschlag | `PUT /api/proposals/{uuid}` | planner |
| Fehlgeschlagene Zustellung wieder aufnehmen | `POST /api/proposals/{uuid}/retry` | approver |
| Begründete Ablehnung | `POST /api/proposals/{uuid}/rejection` | approver |
| Erklärung | `POST /api/proposals/{uuid}/explanation` | planner, approver |
| Vorgangsfragen und Beschaffungsprüfung | `POST /api/proposals/{uuid}/assistant` | planner, approver |
| Lieferantenverzeichnis | `GET /api/suppliers` | approver |
| Lieferant und Konditionen speichern | `PUT /api/suppliers/{uuid}` | approver |
| Wareneingang buchen | `PUT /api/proposals/{uuid}/receipts/{receiptId}` | warehouse |
| Freigabe | `POST /api/proposals/{uuid}/approval` | approver |
| Status | `GET /api/proposals/{uuid}` | planner, approver, auditor |
| Audit-Verlauf | `GET /api/proposals/{uuid}/audit` | planner, approver, auditor |

Bei **Zustellung fehlgeschlagen** kann der Einkauf die Zustellung mit derselben Bestell-ID wieder aufnehmen. Der Audit-Eintrag der bisherigen Versuche bleibt erhalten. Der Compose-Recovery-Test mit `--terminal` übt diesen Zustand aus.

## Einsatzgrenzen

Die Demo nutzt synthetische Daten, Beispielpasswörter und eine lokal gebundene Partnersandbox. Das Coderepository kann als Portfolio veröffentlicht werden. Der lokale Demo-Stack ist für den Betrieb auf dem eigenen Rechner vorgesehen. Vor einer öffentlichen Bereitstellung gehören OIDC, TLS, gepflegte Abhängigkeiten sowie erneute Sicherheits- und Integrationstests in den Releaseumfang.

## Im Interview

Die ERP-Transaktion speichert die Freigabe, ihren Audit-Eintrag und den Versandauftrag gemeinsam. Der Poller sperrt genau den ausgewählten Auftrag. Wenn der Partner die Bestellung annimmt und die lokale Speicherung scheitert, verwendet der nächste Versuch dieselbe Bestell-ID. Die Sandbox liefert dieselbe Referenz zurück. Ein externer Dienst muss diese Semantik vertraglich garantieren.

Der Forecast nutzt die vorletzten sieben Tage zur Modellauswahl und prüft das gewählte Modell in der letzten Woche gegen die Baseline. Die zukünftige Prognose verwendet anschließend die gesamte bekannte Reihe. Die ERP-Fachregel verwendet Lieferhorizont und Bestand und speichert ihre Eingaben am Vorschlag, damit die Berechnung später nachvollziehbar bleibt.

Die synthetische Demo rechnet ab dem letzten Importtag mit einem festen Bestandssnapshot. Die erste Scheibe verwendet vorbereitete Stammdaten, einen Bestandssnapshot und lokale Demo-Identitäten. Verschiedene Import-IDs werden unabhängig geplant. Das kann bei überlappender Historie zu konkurrierenden Vorschlägen führen. Die Folgestufe vor einem Pilotbetrieb braucht deshalb eine SKU/Lager-Disposition, die bereits offene Bestellungen einrechnet. Keycloak, RabbitMQ, n8n, pgvector und RAG sind im Backlog. Der [Portfolio-Leitfaden](docs/portfolio.md) ordnet die vorhandenen Projektbelege verschiedenen Einstiegsrollen zu.

## ERPNext-Adapter

Der industrielle Freigabeablauf kann Bestellentwürfe an ERPNext übergeben. Die vorhandene Outbox verwendet dafür ein konfigurierbares OrderGateway. Standardmäßig bleibt der lokale Sandbox-Vertrag aktiv.

- [Einrichtung, REST-Vertrag und Architektur](docs/erpnext-integration.md)
- [Eigene Lernaufgabe](docs/erpnext-lernaufgabe.md)
- [Tatsächlich ausgeführte Tests und offene Abnahmen](docs/erpnext-testprotokoll.md)


## Gastronomie-Zutatenplanung

Der Absatzimport unterstützt Café und Pizzeria. Pizza-Verkäufe werden über hinterlegte Rezepturen in Bedarf für Mehl, Mozzarella, Tomatensauce und Beläge umgerechnet. Der Einkauf erhält einen gespeicherten Zutatenvorschlag.

- [Pizzeria-CSV ausprobieren](demo/pizzeria-verkaeufe.csv)
- [Berechnung, Rezepte und eigene Übung](docs/gastronomie-zutaten.md)

## Seitenübergreifender KI-Chat

Nach der Anmeldung öffnet „KI-Chat“ die allgemeine Hilfe. Der Chat bleibt beim Wechsel des Arbeitsbereichs erhalten. Er kennt Rolle und Seitenhilfe. Der Chat liest Lagerbestände für alle Rollen, eingereichte Zutatenbedarfe und offene Industrie-Vorschläge für Einkauf und Disposition sowie Angebotsvergleiche für den Einkauf. Ein Sprachmodell schlägt eine oder mehrere lesende Abfragen vor. Das Backend akzeptiert nur bekannte Werkzeuge und ergänzt eindeutige Anfragen über Schlüsselwörter. Bei Ausfall des Modells bleiben die Direktabfragen verfügbar. Die optionale KI-Einschätzung steht getrennt von den ERP-Daten. Der Assistent im einzelnen Vorgang hat zusätzlich Zugriff auf die jeweiligen Bestelldaten. Beide arbeiten lesend.

Der allgemeine Chat hält bis zu 30 Gesprächspaare im Arbeitsspeicher der Seite und nutzt die letzten drei als Kontext. Abmeldung, Neuladen oder „Chat löschen“ entfernen den flüchtigen Verlauf. „Speichern“ legt auf Wunsch die letzten drei Frage-Antwort-Paare (Antworten bis 900 Zeichen) für das Konto in PostgreSQL ab. „Speicher löschen“ entfernt diese Kopie. Geteilte Demo-Konten teilen auch diesen Speicher. NVIDIA ist optional und erhält bei Aktivierung die Frage, je nach Frage den Gesprächskontext, die rollenbezogene Seitenhilfe oder die abgerufenen ERP-Daten einschließlich Preisen und Beständen. Bei fehlender Modellantwort erscheint eine als solche gekennzeichnete Seitenhilfe.

### Lieferanten und ERPNext

Im Einkauf öffnet der KI-Chat die Lieferantensuche. Die lokale Vorauswahl verlinkt auf Anbieter-Websites. Eine separate Google-Suche verwendet Produkt und optional Ort. „Als Lieferant vorbereiten“ öffnet ein Formular zur Prüfung. Preise aus Suchtreffern müssen am Originalangebot geprüft werden. Der Versand von Anfragen bleibt manuell.

Für Café und Pizzeria unterstützt die [ERPNext-Anbindung](docs/erpnext-integration.md) die manuelle Übergabe freigegebener Fehlmengen als Entwurf. Die Industrie überträgt neue Freigaben automatisch an den eingestellten Adapter.

### Bestandswarnungen und Vorbereitung im Chat

Bei angemeldeten Benutzern prüft die Oberfläche beim Start und minütlich bei sichtbarem Tab, ob freie Bestände am oder unter dem Sicherheitsbestand liegen oder fällige Zugänge noch offen sind. Die Meldungen beziehen sich auf die gespeicherten Liefertermine, auch bei historischen Beispieldaten.

„Prüfe Prognose und Bestellvorschläge“ zeigt gespeicherte Bedarfsprognosen und passende Vorgänge. Für noch nicht berechnete Absatzimporte kann die Disposition nach einem bewussten Klick den bestehenden Planungsdienst aufrufen. Der Chat hat kein Werkzeug zur Freigabe. Der Einkauf prüft den Vorgang separat. Die Angebotsanalyse vergleicht hinterlegte Konditionen. Eine Bestellung bei einem alternativen Anbieter wird dadurch nicht ausgelöst.

### Angebotssuche und Auswertung

Die Lieferantensuche nutzt [Tavily Keyless](https://docs.tavily.com/documentation/keyless). Erst nach Klick werden Produkt und Ort an Tavily übermittelt. Die Anwendung sendet keine Zahlungsdaten oder API-Schlüssel. Bei erreichtem Limit bleibt der externe Link zur Websuche verfügbar.

Ein Suchtreffer kann als Entwurf geöffnet werden. „Angebot auswerten“ erkennt einfache Textformate wie „2,50 EUR/kg netto, ab 5 kg, Lieferzeit 3 Tage“. Anbieter, Einheit und Konditionen vor dem Speichern anhand der Quelle prüfen. Versandkosten und Umsatzsteuer sind im Vergleich unberücksichtigt. Der Anfrageentwurf wird nicht verschickt.

Der Vergleich sortiert fristgerechte Angebote zuerst. Die Punktzahl umfasst 50 Punkte für den relativen Preis (günstigste Nettosumme geteilt durch eigene Nettosumme), 30 für die relative Lieferzeit (kürzeste durch eigene Lieferzeit) und 20 für die manuelle Zuverlässigkeit. Ohne vollständige Bewertungen werden Preis und Zeit auf 100 Punkte normiert.

## Dashboard

Nach der Anmeldung öffnet „Dashboard“ den Bericht. Der Zeitraum von drei, sechs oder zwölf Kalendermonaten bezieht sich auf die Freigaben (UTC, laufender Monat eingeschlossen). Die weiteren Karten zeigen den aktuellen Stand. Die Anzeige aktualisiert sich bei sichtbarem Tab im Minutenabstand.

- Die Industrie zählt Freigaben laut Audit, auch wenn die Zustellung noch aussteht. Für Café und Pizzeria zählen die Entscheidungen des Einkaufs separat.
- Nur der Einkauf sieht Schätzungen zu heutigen Bezugspreisen und günstigere Alternativen für offene Vorschläge. Unbekannte Preise werden ausgelassen. Es handelt sich um keine Buchhaltungswerte.
- Die Lieferübersicht zeigt erhaltene Mengen und aktuell überfällige Aufträge mit ERP-Referenz. Die Warnungen erfassen auch offene Zugänge ohne zugeordneten Vorschlag.
- Die Prognosekarte zeigt den mittleren absoluten Fehler des letzten gespeicherten Modellvergleichs pro Artikel.
- „Excel-XML“ exportiert eine SpreadsheetML-Arbeitsmappe mit mehreren Tabellen. „Drucken / PDF“ öffnet den Druckdialog. Die optionale Zusammenfassung nutzt das lokale Modell und betrachtet zwölf Kalendermonate sowie die aktuelle Warnlage aller Industrieartikel.
