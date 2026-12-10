# SupplyChain AI – Intelligent ERP & Logistics Platform

Java-21-ERP für die Beschaffungsplanung mit separatem FastAPI-Forecast. Die erste Scheibe importiert Tagesabsatz, berechnet eine Fehlmenge, prüft die Einkaufsrolle und überträgt eine freigegebene Bestellung per REST an eine lokale, persistente Partnersandbox.

**English summary.** A runnable procurement workflow for an ERP portfolio. Angular visualizes historical demand and daily predictions, Java controls authorization and transactional approval, and a FastAPI service compares a statistical model against a seasonal baseline. The integration uses a durable outbox and an idempotent local ERP sandbox.

[Planung und Architektur](docs/planung.md) · [Architekturentscheidungen](docs/adrs.md) · [Testprotokoll](docs/testprotokoll.md)

![Prognosepanel mit historischen Tageswerten, Testzeitraum und 303 Stück Bestellmenge](docs/assets/prognose-demo.png)

## Lokal starten

Docker Desktop starten und im Projektordner ausführen:

```sh
docker compose --env-file .env.example up --build -d
```

Die [Beschaffungsoberfläche](http://127.0.0.1:4200) läuft lokal auf Port 4200. Falls dort bereits ein Dienst läuft, lässt sich der Port mit `WEB_PORT` ändern.

| Demo-Konto | Passwort | Aufgabe |
|---|---|---|
| `planner` | `local-planner-demo` | Absatzdaten importieren und Vorschläge berechnen |
| `approver` | `local-approver-demo` | Vorschlag freigeben, begründet ablehnen oder Zustellung wiederholen |
| `warehouse` | `local-warehouse-demo` | Bestände einsehen und Wareneingänge buchen |
| `auditor` | `local-auditor-demo` | Vorgänge, Audit und Ablehnungsgründe lesen |

1. **Demo starten** wählen und sich als `planner` anmelden.
2. **Demo-Datensatz laden** und **Demo-Vorschlag berechnen** auswählen. Bedarf, Bestellmenge und Prognose lassen sich direkt am Vorschlag prüfen.
3. **Zum Einkauf wechseln** wählen und sich als `approver` anmelden. Die Adresse enthält die ID desselben Vorgangs. Unter **Vorgang teilen** ist der Link kopierbar.
4. **Bestellung freigeben** öffnet die letzte Prüfung von Artikel, Menge und Lieferant. **Freigabe erteilen** startet den ERP-Versand. Unter **ERP-Zustellung** erscheint die Quittung automatisch. Dort lässt sich die Referenz kopieren und der Audit-Verlauf öffnen. Nach einem längeren Verbindungsproblem lässt sich der Stand über **Aktualisieren** prüfen.
5. Nach der ERP-Quittung **Zum Lager wechseln** wählen und sich als `warehouse` anmelden. Im angezeigten Vorgang die tatsächlich gelieferte Menge buchen.

Nach der Anmeldung öffnet **Vorgänge** die Liste mit Suche und Statusfilter. Über **Absatzimport** erstellt die Disposition neue Vorschläge. **Einkaufswissen** öffnet die Richtliniensuche in einer eigenen Ansicht. Im geöffneten Vorgang enthält **Übersicht** die Bestellmenge, Aktionen, ERP-Quittung und den KI-Assistenten. Über **Prognose**, **Lieferanten** und **Audit** sind die Details erreichbar. Die Browser-Zurück-Taste wechselt zur vorherigen Ansicht.

Der [API-Vertrag](http://127.0.0.1:8080/v3/api-docs) wird vom ERP bereitgestellt. Die Demo-Zugangsdaten gelten für den lokalen Betrieb. Für eigene Werte eine ignorierte `.env` verwenden. Setze darin `WAREHOUSE_PASSWORD`, um das Lagerkonto zu aktivieren. Die Webanwendung hält Demo-Zugangsdaten im Arbeitsspeicher der Seite. Keycloak/OIDC bleibt eine separate Ausbaustufe.

## Eigene Absatzdatei

Unter **Absatzimport → Eigene JSON-Datei hochladen** kannst du einen Datensatz für einen vorhandenen Artikel auswählen. Die Vorschau zeigt Artikelnummer, Anzahl Tageswerte und erstes bis letztes Datum in der Datei. Die verbindliche Prüfung erfolgt beim Berechnen. Bei einer Lücke oder einem Duplikat nennt das ERP das betroffene Datum. Bei fehlenden Feldern oder ungültigen Stückzahlen hilft die Angabe des Tageswerts beim Korrigieren. Wähle die korrigierte Datei danach erneut aus.

## Entscheidungsoptionen und Assistenz

Die **Vorgangsliste** durchsucht alle Vorschläge nach Artikel, Vorgangs-ID, Lieferant oder ERP-Referenz und zeigt bis zu 25 Treffer pro Seite. Unter **Gespeicherte Filter** kannst du Suchtext, Status und Aufgabenbereich je Demo-Konto in diesem Browser ablegen. Einkauf kann einen offenen Vorschlag mit einem Pflichtgrund ablehnen. Revision sieht dieselbe Vorgangshistorie und den protokollierten Grund.

Als Einkauf findest du unter **Vorgänge** die **Aufgaben im Einkauf**. **Freigabe nötig** zeigt offene Vorschläge mit positiver Bestellmenge. **Zustellung prüfen** zeigt fehlgeschlagene Übertragungen. **Wareneingänge offen** enthält bestätigte ERP-Bestellungen mit Restmenge und führt zur Wareneingangsansicht im Vorgang. Die Zähler beziehen sich auf alle Vorgänge vor der Suche. Nach einer Entscheidung oder Wareneingangsbuchung wird die Arbeitsliste beim Zurückkehren neu geladen.

**KI-Assistent** oben im geöffneten Vorschlag lädt ERP-Fakten zur Bestellmenge, zum Bestand, zur Prognose und zu den Vergleichsangeboten. Für eine KI-gestützte Schwerpunktwahl kann ein lokal installiertes, toolfähiges Ollama-Modell mit `ERP_OLLAMA_MODEL` konfiguriert werden, zum Beispiel `qwen2.5:3b`. `ERP_OLLAMA_URL` steuert den Modell-Endpunkt. Compose verwendet standardmäßig `http://host.docker.internal:11434`. Das Modell wählt beim Tool-Aufruf optional einen von drei Erklärungsschwerpunkten. Java formuliert die Antwort aus den ERP-Fakten. Ohne Modell oder bei einer ungültigen Modellantwort nutzt Java die Standardreihenfolge.

Das Modell kann ausschließlich das Werkzeug `get_proposal_facts` mit einem optionalen Erklärungsschwerpunkt aufrufen. Java bindet den Aufruf an den aktuell geöffneten Vorschlag. Es gibt keinen Tool-Zugriff auf Freigabe, Ablehnung, Versand oder fremde Vorgänge. Maßgeblich bleiben die sichtbaren ERP-Fakten und der gespeicherte Fachvorschlag. [Ollama Tool Calling](https://docs.ollama.com/capabilities/tool-calling)

In der **Entscheidungsgrundlage** eines offenen Vorschlags stehen der zusätzliche Bestellbedarf, der vorgesehene Lieferant und das günstigste rechtzeitige Demo-Angebot. Preise werden zusammen mit der jeweiligen Angebotsmenge dargestellt. Der **KI-Assistent** ergänzt die ERP-Erklärung um einen verlinkten Originalauszug. Die Oberfläche wählt die Richtlinie anhand der Angebotslage. Das ERP prüft den Zugriff und liefert den gespeicherten Abschnitt. Bei Freigabe bleibt der im Vorschlag gespeicherte Lieferant maßgeblich.

Unter **KI-Assistent → Fragen zu diesem Vorgang** kannst du nach Bestellmenge, Wareneingang oder einer Einkaufsrichtlinie fragen. Das lokale Modell wählt eine passende lesende Funktion. Java bindet die Ausführung an die angemeldete Rolle und den geöffneten Vorgang. Die Antwort entsteht aus ERP-Daten oder dem Originaltext. Bekannte Themen werden bei einem Modellausfall per Fallback zugeordnet.

### Lieferverzug simulieren

Im offenen Bestellvorschlag mit positiver Bestellmenge öffnet **Lieferverzug prüfen** eine Simulation für 0 bis 28 Kalendertage. Das ERP vergleicht den geplanten und den verschobenen Liefertermin mit dem gespeicherten Planungshorizont. Es zeigt die bis dahin ungedeckte Menge, das günstigste rechtzeitige Demo-Angebot eines anderen Lieferanten und den Originalabschnitt der Einkaufsrichtlinie. Im frischen Pumpenbeispiel verschiebt eine Verzögerung von drei Tagen die Lieferung vom 30. November auf den 3. Dezember. Bis zum 30. November bleiben dadurch 168 Stück ungedeckt.

Der Assistent nutzt das lesende Werkzeug `simulate_delivery_delay`. Spring Boot prüft die eingegebenen Tage und berechnet die Auswirkungen aus den gespeicherten Planungsdaten. Das Modell ordnet den Werkzeugaufruf zu und das ERP erstellt die Antwort aus den berechneten Werten. Bei Bedarf verwendet das ERP denselben Szenariopfad ohne Modell. Änderungen am Lieferanten und Freigaben bleiben separate Benutzeraktionen.

## Einkaufswissen mit Quellen

Öffne nach der Anmeldung **Einkaufswissen** und wähle **Beispielfrage zum Lieferhorizont**. Die Ansicht zeigt den Auszug und seine Kennung, Version und Abschnittsnummer. Über **Quelle öffnen** lässt sich derselbe Abschnitt erneut laden.

1. Flyway V5 lädt synthetische Richtlinienabschnitte mit einer Zugriffsgruppe. PostgreSQL indiziert Titel, Überschrift und Inhalt als gewichteten deutschen Volltext.
2. Java bestimmt die Zugriffsgruppe aus der angemeldeten Rolle. Die Abfrage liefert maximal vier berechtigte Treffer. Die Einkaufsrolle sieht zusätzlich einen getrennten Demo-Konditionsvermerk. Auch der direkte Quellenabruf prüft dieselbe Berechtigung.
3. Das optionale lokale Modell sieht Frage und freigegebene Treffer. Es darf per Tool-Aufruf eine Trefferposition auswählen. Java validiert die Position und gibt den Originalauszug zurück. Bei fehlender gültiger Modellauswahl zeigt die Anwendung den bestplatzierten Suchtreffer an.

Die Wissensbasis nutzt eine extraktive Antwort mit Volltextsuche. Dokument-Upload, Vektorsuche und frei formulierte Synthesen über mehrere Dokumente bleiben spätere Erweiterungen. [PostgreSQL-Volltextsuche](https://www.postgresql.org/docs/17/textsearch-controls.html)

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

Ein späterer Zugang über 80 Stück wird erst außerhalb dieses Horizonts erwartet. Die Daten beziehen sich auf das historische Demoszenario und zählen fällige offene Restmengen als erwartete Zugänge. Bei Freigabe wird derselbe Artikel gesperrt und die Bestandsposition erneut geprüft. Neue Zusagen für denselben Horizont können einen älteren Vorschlag veralten lassen. Für Artikel mit Beschaffungsrichtlinie zählt eine gelieferte Teilmenge zum physischen Bestand. In der Bestandsposition bleibt ihre offene Restmenge bis zur vollständigen Buchung erfasst.

## Wareneingang buchen

Nach bestätigter ERP-Zustellung steht in der **Übersicht** der Abschnitt **Wareneingang**. Das Lager trägt die Lieferscheinnummer und die tatsächlich gelieferte Stückzahl ein oder übernimmt für eine vollständige Lieferung die offene Restmenge. Nach der Buchung zeigt die Ansicht die eingegangene Menge, die Restmenge und den aktuellen Artikelbestand. Die **ERP-Quittung** dokumentiert die Übertragung der Bestellung. Die separate **Wareneingangsbuchung** dokumentiert die physische Lieferung und erscheint im Audit.

Bei einer zu hoch erfassten Menge öffnet das Lager unter **Gebuchte Lieferungen** die Aktion **Buchung korrigieren**. Nach Eingabe von Stückzahl und Grund zieht das ERP die Gegenbuchung vom Bestand ab und erhöht die offene Bestellmenge. Im **Bestandsverlauf** ist die negative Bewegung mit Lieferscheinnummer, Grund und Bezug zur ursprünglichen positiven Buchung sichtbar. Für frühere Buchungen ohne Lieferscheinnummer bleibt die Buchungs-ID als Bezug verfügbar.

Bei unklarer Antwort verwendet **Buchung erneut senden** dieselbe Buchungs-ID. Eine bereits gespeicherte Lieferung wird höchstens einmal auf den Bestand gebucht.

Unter **Lager & Bestände** suchst du nach Artikelnummer oder Name und kannst die Liste auf Artikel mit offenen Lieferungen eingrenzen. Die Artikelansicht zeigt den physischen Bestand, Reservierungen, offene Zugänge nach geplantem Termin und die jüngsten gebuchten Wareneingänge. Jeder gebuchte Zugang führt zur Bestellung. Die Demo verwendet einen Bestand je SKU. Historische Eröffnungswerte stehen im Bestand, die Buchungshistorie beginnt mit den im ERP gebuchten Wareneingängen.

## Lieferanten vergleichen

Im **Beschaffungsbeispiel** erscheinen unter **Lieferantenvergleich** synthetische Konditionen für dieselbe Bedarfsmenge. Pro Angebot gilt die größere Menge aus Bedarf und Mindestabnahme. Sortiert wird zuerst nach Einhaltung des Lieferhorizonts, dann nach Nettogesamtpreis. Die Preise sind EUR netto ohne Fracht oder Rabatt. Das erwartete Datum ist auf den letzten Importtag bezogen.

Bei einem Bedarf von 168 Stück liegt Elbe Pumpenservice mit 2.024,40 EUR netto auf dem ersten Platz der rechtzeitigen Angebote. Baltik Versorgung hat den niedrigsten Preis, liegt mit zehn Tagen aber hinter dem Sieben-Tage-Horizont. Neckar Industriebedarf erreicht einen niedrigeren Stückpreis als Elbe, erfordert jedoch mindestens 200 Stück.

Der lesende Endpunkt `GET /api/proposals/{uuid}/suppliers` stellt dieselben Fakten für beide Demo-Rollen bereit. Die Anzeige dient dem Vergleich von Konditionen. Der gespeicherte Fachvorschlag verwendet seinen Bezugslieferanten. Für einen späteren agentischen Lieferantenwechsel braucht es eine neue Berechnung und eine erneute Freigabe mit den gewählten Konditionen.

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

Der [GitHub-Actions-Workflow](.github/workflows/verify.yml) führt Build, JUnit, pytest, API, Browser und den Partner-Wiederanlauf aus. Der separate Job **PostgreSQL integration tests** startet PostgreSQL 17 mit Testcontainers und führt die produktiven Flyway-Migrationen aus. Er prüft konkurrierende Wareneingänge, die Wiederholung derselben Buchungs-ID, konkurrierende Gegenbuchungen und Rollback bei einem erzwungenen Fehler im Audit-Insert. Die Workflowübersicht zeigt die Ergebnisse je Test. **postgres-integration-junit** enthält die XML-Berichte.

Mit laufendem Docker lässt sich der Integrationstest aus dem Projektordner reproduzieren:

```sh
mvn -f erp/pom.xml -Ppostgres-it verify
```

Der Wiederanlauf-Test ist separat reproduzierbar. Dazu den Stack mit `docker compose --env-file .env.example -p supplychain-recovery up --build -d` starten und anschließend im Projektordner `python3 demo/recovery.py --project supplychain-recovery` ausführen. Die Partnersandbox wird dabei kurz gestoppt.

Mit `docker compose --env-file .env.example down` beendest du den Standardstack. Die Named Volumes für PostgreSQL und die Partnersandbox erhalten die Demo-Daten.

| Schritt | HTTP | Rolle |
|---|---|---|
| Import | `PUT /api/imports/{uuid}` | planner |
| Forecast und Vorschlag | `PUT /api/proposals/{uuid}` | planner |
| Fehlgeschlagene Zustellung wieder aufnehmen | `POST /api/proposals/{uuid}/retry` | approver |
| Begründete Ablehnung | `POST /api/proposals/{uuid}/rejection` | approver |
| Erklärung | `POST /api/proposals/{uuid}/explanation` | planner, approver |
| Freigabe | `POST /api/proposals/{uuid}/approval` | approver |
| Status | `GET /api/proposals/{uuid}` | planner, approver, auditor |
| Arbeitsliste und Suche | `GET /api/proposals/worklist` | planner, approver, auditor |
| Frage zum Vorgang | `POST /api/proposals/{uuid}/assistant` | planner, approver |
| Audit | `GET /api/proposals/{uuid}/audit` | planner, approver, auditor |
| Lagerartikel und Bestandsverlauf lesen | `GET /api/inventory`, `GET /api/inventory/{sku}` | planner, approver, warehouse, auditor |
| Wareneingang lesen | `GET /api/proposals/{uuid}/receipts` | planner, approver, warehouse, auditor |
| Gebuchte Lieferungen lesen | `GET /api/proposals/{uuid}/receipts/bookings` | planner, approver, warehouse, auditor |
| Teil- oder Restlieferung buchen | `PUT /api/proposals/{uuid}/receipts/{receiptId}` | warehouse |
| Gegenbuchung erfassen | `PUT /api/proposals/{uuid}/receipts/{receiptId}/corrections/{correctionId}` | warehouse |

Bei **Zustellung fehlgeschlagen** kann der Einkauf die Zustellung mit derselben Bestell-ID wieder aufnehmen. Der Audit-Eintrag der bisherigen Versuche bleibt erhalten. Der Compose-Recovery-Test mit `--terminal` übt diesen Zustand aus.

## Einsatzgrenzen

Die Demo nutzt synthetische Daten, Beispielpasswörter und eine lokal gebundene Partnersandbox. Das Coderepository kann als Portfolio veröffentlicht werden. Der lokale Demo-Stack ist für den Betrieb auf dem eigenen Rechner vorgesehen. Vor einer öffentlichen Bereitstellung gehören OIDC, TLS, gepflegte Abhängigkeiten sowie erneute Sicherheits- und Integrationstests in den Releaseumfang.

## Im Interview

Die ERP-Transaktion speichert die Freigabe, ihren Audit-Eintrag und den Versandauftrag gemeinsam. Der Poller sperrt genau den ausgewählten Auftrag. Wenn der Partner die Bestellung annimmt und die lokale Speicherung scheitert, verwendet der nächste Versuch dieselbe Bestell-ID. Die Sandbox liefert dieselbe Referenz zurück. Ein externer Dienst muss diese Semantik vertraglich garantieren.

Der Forecast nutzt die vorletzten sieben Tage zur Modellauswahl und prüft das gewählte Modell in der letzten Woche gegen die Baseline. Die zukünftige Prognose verwendet anschließend die gesamte bekannte Reihe. Die ERP-Fachregel verwendet Lieferhorizont und Bestand und speichert ihre Eingaben am Vorschlag, damit die Berechnung später nachvollziehbar bleibt.

Die synthetische Demo rechnet ab dem letzten Importtag mit einem festen Bestandssnapshot. Die erste Scheibe verwendet vorbereitete Stammdaten, einen Bestandssnapshot und lokale Demo-Identitäten. Verschiedene Import-IDs werden unabhängig geplant. Das kann bei überlappender Historie zu konkurrierenden Vorschlägen führen. Die Folgestufe vor einem Pilotbetrieb braucht deshalb eine SKU/Lager-Disposition, die bereits offene Bestellungen einrechnet. Keycloak, RabbitMQ, n8n und die Erweiterung der Wissenssuche um pgvector sind im Backlog. Der [Portfolio-Leitfaden](docs/portfolio.md) ordnet die vorhandenen Projektbelege verschiedenen Einstiegsrollen zu.
