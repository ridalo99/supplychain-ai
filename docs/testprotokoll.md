# Testprotokoll

## 2. Januar 2027 · Dashboard, Chat und Zutaten

Die folgenden Ergebnisse stammen aus getrennten lokalen Läufen mit Demodaten.

| Prüfung | Ergebnis |
|---|---|
| Maven und JUnit | 34 bestanden, zwei übersprungen |
| Angular | Produktionsbuild erfolgreich |
| [Dashboard](../web/tests/dashboard.spec.ts) | Zwei Tests bestanden. Rollenrechte, Monatsauswahl, XML-Ausgabe, mobile Breite und Druckansicht geprüft |
| [KI-Chat](../web/tests/guide.spec.ts) | Drei Tests bestanden. Navigation, Datenzugriff, getrennte Gesprächsspeicher und Vorschläge ohne Freigabe geprüft |
| [Zutaten](../web/tests/ingredients.spec.ts) und Lieferanten | Fünf gezielte Tests bestanden. Filialbestand, zwei Zutaten pro Lieferant, Einheiten, Vergleich und bestehende Industrieartikel geprüft |
| [Websuche](../web/tests/erpnext-food.spec.ts) | Zwei Browserprüfungen bestanden. Treffer und Suchlimit simuliert. Der Live-Aufruf lieferte HTTP 429 |

Der lokale Modelltest zeigte zunächst eine falsche Aussage über überfällige Lieferungen. Die endgültige Fassung berechnet die Zahlen im Backend und prüft die Aktionsauswahl des Modells. Die erneute Abfrage meldete für den Testbestand 180 überfällige Stück. Der Excel-Test prüft die XML-Struktur, die Darstellung in Desktop-Excel wurde nicht geprüft.

## 1. Januar 2027 · Beschaffungsprüfung und Lieferantenverwaltung

Die Tests verwendeten eine isolierte lokale PostgreSQL-Datenbank und die ERP-Sandbox mit synthetischen Daten.

| Prüfung | Ergebnis |
|---|---|
| Java 21 und JUnit | 31 bestanden, zwei optionale Live-Modelltests im Standardlauf übersprungen |
| Forecast und pytest | 5 bestanden, eine Warnung zum AnyIO-Alias in Starlette |
| HTTP-Abnahme | Import, Rollen, konkurrierende Freigaben, Audit, Lieferhorizont, Mindestmengen und Duplikatschutz bestanden |
| Angular und Playwright | Produktionsbuild erfolgreich. 17 Szenarien im Hauptlauf bestanden. Den Lagerfall separat mit der Lagerrolle geprüft, insgesamt 18 bestanden. |

Die Prüfung der offenen Wareneingangsmenge bezog sich zunächst auf zwei identische Textstellen im Gesprächsverlauf und im aktuellen Ergebnis. Nach Einschränkung auf die aktuelle Antwort bestand der Test für Teilbuchung, Restlieferung und Korrektur.

**Modellgrenzen.** Qwen 2.5 3B wurde lokal mit synthetischen Bestelldaten erprobt. Das Modell deutete in einzelnen Läufen Mengen falsch. Die sichtbaren ERP-Fakten bleiben maßgeblich. Der Test für NVIDIA verwendet simulierte HTTP-Antworten. Die Tests belegen keine allgemeine Antwortqualität oder produktive Einsparung.

### Live-Test mit NVIDIA

Der bisherige Nano-Endpunkt meldete HTTP 410. Nach dem Wechsel auf Nemotron 3.5 Lightning lieferte die API für BRG-6205 beide Fachanalysen und eine Zusammenfassung. Das Modell erklärte den Bestellvorschlag mit 348 Stück Bedarf und 45 Stück Bestand und wies auf fehlende Vergleichspreise hin. Der Test nutzte synthetische Daten ohne Gesprächsverlauf. Der automatisierte Test verwendet weiterhin simulierte Antworten.

## Historische Testläufe

Prüfdatum 8. Dezember 2026. Java 21 im Maven-/Temurin-Container, Python 3.12 im Forecast-Container, PostgreSQL 17 in Docker Compose. Die API-Prüfungen verwenden einen separaten Compose-Projektnamen und Port 18080.

## Planung

Die zehn Planungsartefakte sind in Konzept, ADRs und erweitertem Datenmodell zusammengestellt. In diesem Abschnitt gab es noch keinen Anwendungscode für automatisierte Tests.

## Import und Prognose

- Maven/JUnit `mvn -B package` – 2 Tests bestanden für Stückrundung und ausreichenden Bestand.
- pytest – 3 Tests bestanden für zeitlichen Holdout und Modellvergleich, Baseline bei Gleichstand und Ablehnung von Tagesduplikaten. Starlette meldete eine DeprecationWarning zu einem AnyIO-Alias.
- `docker compose config -q` und Python-Syntaxprüfung waren erfolgreich.

## Freigabe und Übertragung

Beim ersten Start erreichte der API-Test den Port während Tomcats Initialisierung und erhielt einen Verbindungsabbruch. Die Bereitschaftsprüfung behandelt diesen Abbruch jetzt als vorübergehenden Startzustand. Beim nächsten Lauf funktionierten Import, Forecast und Freigabe. Die Partnersandbox antwortete beim Versand mit HTTP 400, weil sie für die JSON-Anfrage eine Content-Length erwartet. Der REST-Adapter setzt Typ und Länge anhand der tatsächlich gesendeten UTF-8-Bytes.

### Erfolgreicher Wiederholungslauf

| Prüfung | Beobachtung |
|---|---|
| Import | HTTP 401 ohne Identität, 400 bei doppeltem Tag, stabiler Replay und 409 bei geänderter Payload |
| Prognose | `trend-weekdays-v1`, 347,641058 Stück für 7 Tage, Kandidat-MAE 1,433 gegenüber Baseline-MAE 2,429 auf dem synthetischen Holdout |
| Vorschlag | 303 Stück bei 45 Stück Bestand. Ausreichender Bestand ergibt null und spätere Freigabe mit HTTP 409 |
| Freigabe | Planer erhält HTTP 403. Parallele Freigaben erzeugen genau einen Freigabe-Auditeintrag |
| Versand | Eine externe Bestellreferenz und ein Versand-Auditeintrag. Wiederholte Freigabe gibt denselben erreichten Zustand zurück |
| Partnerwiederanlauf | Vorübergehender Ausfall wird als Retry protokolliert. Nach Wiederanlauf quittiert die Sandbox die Bestellung |
| Partner-Idempotenz | Dieselbe Bestellung liefert nach Partnerneustart dieselbe Referenz. Geänderte Payload mit identischer ID ergibt HTTP 409 |
| Versuchslimit | Bei durchgehend gestoppter Sandbox bestätigt eine zusätzliche API-Prüfung vier Retry-Einträge und FAILED beim fünften Zustellfehler. Nach Wiederanlauf bleibt der Vorgang FAILED |

## Geltungsbereich

Die synthetischen Testreihen dienen der Verifikation des Workflows. Produktionseignung des Forecasts, Browser-Verhalten, Keycloak, Broker, RAG und ein realer Partnervertrag sind Gegenstand der Folgephasen.

## Phase C1 – Angular-Arbeitsplatz und CI

Prüfdatum 8. Dezember 2026.

| Prüfung | Ergebnis |
|---|---|
| Angular-Produktionsbundle lokal | Erfolgreich kompiliert. Initiales JavaScript und CSS zusammen rund 187 kB unkomprimiert. Der Host nutzte Node 25, das Container- und CI-Setup verwendet Node 24 |
| Java-21-Build mit Session- und Vorschlagslisten-Endpunkten | 2 JUnit-Tests bestanden |
| Chromium-UI-Test mit abgefangenen API-Antworten | 1 Test bestanden für Tastaturfokus, Hinweis bei ungültiger Anmeldung und Ablehnung einer defekten Importdatei |
| Compose-Konfiguration | `docker compose config -q` erfolgreich |
| Chromium-End-to-End gegen reale Dienste | Offen. Der lokale Angular-Build wurde über einen temporären Proxy ausgeliefert, aber das ERP schloss die Verbindung am Session-Endpunkt. Login und fachlicher Ablauf konnten dadurch im Browser nicht gemeinsam verifiziert werden |
| Wiederholung der Backend-Integration | Offen. Der Forecast-Container meldete beim pytest-Start einen I/O-Lesefehler. Die dahinter liegenden API- und Wiederanlaufprüfungen liefen in diesem Wiederholungslauf nicht |
| Nginx-Image mit Angular und GitHub Actions | Docker-Image-Build stoppte lokal mit I/O-Fehler im Docker-Speicher. Workflow ist im Repository konfiguriert. Ein GitHub-Lauf steht aus |

Der verfügbare lokale Speicher fiel zeitweise unter 200 MiB. Bei der Browserinstallation trat `ENOSPC` auf. Für den bestandenen UI-Test wurde das bereits lokal vorhandene Chromium verwendet. Die Resultate aus den Phasen A und B stehen separat oben.

## Wiederherstellung der lokalen Demo

Der bestätigte Docker-Desktop-Neustart konnte die hängenden Prozesse nicht innerhalb des Zeitlimits beenden. Für die laufende Demo wurden Java 21, eine separate PostgreSQL-17.11-Datenbank, FastAPI und die Partnersandbox lokal am Loopback gestartet. Das Angular-Produktionsbundle wird auf Port 4200 mit einem lokalen HTTP-Proxy zum ERP ausgeliefert. Die PostgreSQL-Daten für diesen Lauf sind unabhängig von Docker-Volumes.

Am 8. Dezember 2026 bestanden der native Maven-Build mit 2 JUnit-Tests und pytest mit 3 Tests. Über den Web-Port lieferten beide Demo-Konten gültige Sitzungsinformationen mit den erwarteten Rollen. Der REST-End-to-End-Test prüfte Import, Authentifizierung, Forecast, 303 Stück Fehlmenge, parallele Freigabe, externe Quittung und Audit erfolgreich.

## Prognosevisualisierung und Portfolio-Paket

Geprüft am 8. Dezember 2026 mit der lokalen Java-21-/PostgreSQL-/FastAPI-Instanz.

| Prüfung | Ergebnis |
|---|---|
| Java-21-Build und JUnit | 2 Tests bestanden |
| FastAPI und pytest | 3 Tests bestanden. Der Trend-Test prüft Datum und Wert aller sieben Prognosepunkte. Bestehende Starlette-DeprecationWarning |
| Angular-Produktionsbuild | Erfolgreich |
| API-End-to-End | Bestanden. 28 historische Tageswerte, lückenlose Prognosetage, Prognosesumme, Rollen, konkurrierende Freigaben, ERP-Quittung und Audit geprüft |
| Playwright mit Chromium | 2 Tests bestanden. Desktop und Mobilansicht, Tages- und Testwerte, Bestellrechnung, Rollenwechsel, externe Referenz sowie Fehlerhinweise geprüft |
| Bildmaterial | Screenshot aus tatsächlich laufendem Angular-Panel mit synthetischen Demodaten |
| GitHub Actions | Workflow enthalten. Der erste Remote-Lauf steht aus |

Bereits gespeicherte Vorschläge ohne Prognose-Tageswerte können weiterhin geöffnet und freigegeben werden. Für sie zeigt die UI die historische Reihe und die gespeicherte Bedarfssumme. Neue Vorschläge enthalten tägliche Prognosewerte.

## Stabilisierung von Import und ERP-Zustellung

Geprüft am 8. Dezember 2026 mit der nativen lokalen Laufzeit auf Port 4200.

- Angular-Produktionsbuild erfolgreich. Die Demo bietet einen separaten Einstieg für die 112-Tage-Übung sowie einen aufklappbaren Abschnitt für eigene JSON-Dateien.
- Java-21-Maven-Build erfolgreich, 2 JUnit-Tests bestanden. pytest 3 bestanden, bestehende Starlette-/AnyIO-Warnung. Compose-Konfiguration erfolgreich geparst.
- REST-End-to-End erfolgreich. Standarddaten ergeben 303 Stück, die 112-Tage-Übung ergibt 499 Stück. Der Standardvorgang wurde parallel freigegeben, einmal übertragen und mit externer Referenz quittiert.
- Ein terminal fehlgeschlagener synthetischer Testauftrag aus dem Audit wurde mit gleicher Bestell-ID wieder aufgenommen und quittiert. Die Disposition erhielt 403. Eine zweite Retry-Anforderung erhielt 409. Das Audit enthielt genau einen Eintrag RETRY_REQUESTED und endete mit SENT.
- Der Testlauf auf der nativen Ausweichinstallation ersetzt den noch ausstehenden GitHub-Actions-Lauf nicht. Der Compose-Recovery-Test mit --terminal gehört zum ersten CI-Lauf.
- Playwright: 2 Tests bestanden. Reale Rollen- und Bestellstrecke bis ERP-Quittung sowie Fehlerfeedback und Direktladen der 112-Tage-Datei im UI-Test. Dort sind Session und Vorschlagsliste kontrollierte Antworten, die Übungsdatei wird vom Webserver geladen.

## Intelligent Procurement und Bestandsposition

Geprüft am 8. Dezember 2026.

- Java 21 und Angular-Produktionsbuild erfolgreich. JUnit 3 bestanden, pytest 3 bestanden und Playwright 3 bestanden. Compose-Konfiguration erfolgreich geparst.
- Flyway hat V1 und V2 in einem isolierten, leeren PostgreSQL-Schema installiert. Die laufende Demo wurde von V1 auf V2 migriert.
- Der isolierte API-Beschaffungstest sah 168 Stück für zwei gleichzeitige Vorschläge. Es zählten 100 Stück offene Restmenge bis zum Lieferhorizont. Der später erwartete Zugang wurde ausgeschlossen. Parallele Freigaben lieferten einmal HTTP 200 und einmal HTTP 409. Ein neuer Vorschlag rechnete insgesamt 268 Stück erwarteten Zugang an und ergab null zusätzliche Bestellmenge.
- Der bisherige REST-End-to-End-Test blieb erfolgreich. Der Standardfall ergab 303 Stück und eine ERP-Quittung. Die 112-Tage-Übung ergab 499 Stück.
- Chromium prüfte den Direktzugang zum Beschaffungsbeispiel und die sichtbaren Komponenten der Rechnung. Der bisherige Rollenwechsel bis zur ERP-Quittung blieb grün.
- Wareneingangsbuchung, Abgleich unklarer Zusagen und Remote-CI gehören zur weiteren Freigabe.

## Forecast-Evaluation mit unabhängiger Testwoche

Geprüft am 8. Dezember 2026 mit der nativen lokalen Laufzeit auf Port 4200.

- Angular-Produktionsbuild erfolgreich. 3 JUnit-, 5 pytest- und 3 Playwright-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung.
- Die pytest-Prüfung verändert nur die sieben Testtage. Modellauswahl und deren MAE bleiben stabil. Bei null Ist-Volumen wird WAPE als nullwertige JSON-Angabe übertragen und im Browser als „nicht definiert“ angezeigt.
- Der REST-End-to-End-Test bestätigte getrennte Datumsfenster, die unabhängigen Kennzahlen und die bestehenden Mengen von 303 und 499 Stück bis zur ERP-Quittung des Standardfalls.
- Chromium bestätigte die zwei Abschnitte im Diagramm, die WAPE-Anzeige, den Rollenwechsel und die Beschaffungsrechnung.
- Auf dem synthetischen Standarddatensatz (Testwoche 17.–23. November 2025) ergaben sich MAE 1,43 Stück und WAPE 2,98 % für das gewählte Trendmodell. Bei der saisonal-naiven Baseline waren es 2,43 Stück und 5,04 %. Dies ist eine einzelne Auswertung auf synthetischen Daten.

## Lieferantenvergleich

Geprüft am 8. Dezember 2026.

- Java-21-Maven-Build und Angular-Produktionsbuild erfolgreich. 3 JUnit-, 5 pytest- und 3 Playwright-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung.
- In einer isolierten Datenbank installierte Flyway V1 bis V3. In der laufenden Demo migrierte Flyway von V2 auf V3.
- Der API-Test bestätigte Authentifizierung, Sortierung nach Lieferhorizont und Nettogesamtpreis, Mindestmenge, erwartetes Datum und Preisberechnung. Nach Deckung der Fehlmenge liefert der Vergleich eine leere Angebotsliste. Parallele Freigaben konnten weiterhin keine zweite Beschaffung anlegen.
- Das bisherige REST-End-to-End-Szenario lief bis zur externen ERP-Quittung. Chromium bestätigte den sichtbaren Lieferantenvergleich und die weiterhin ausgewiesene Zuordnung des Bestellvorschlags zu seinem Bezugslieferanten.
- Die Angebote stammen aus der Demo-Migration. Ein externes Angebotssystem und ein LLM-Agent mit Tool Calling bleiben Folgeschritte.

## ERP-Assistenz, Ablehnung und Revision

Geprüft am 8. Dezember 2026 in der lokalen Demo und in getrennten PostgreSQL-Schemata.

- Angular-Produktionsbuild und Java-21-Maven-Build erfolgreich. 4 JUnit- und 5 pytest-Tests bestanden. Der JUnit-Vertrag akzeptiert ausschließlich den lesenden Tool-Namen mit erlaubten Schwerpunkten. Fremde IDs und ein Freigabe-Tool werden abgelehnt.
- V4 auf der vorhandenen Demo-Datenbank sowie V1 bis V4 in frischen Testschemata erfolgreich migriert. Die API hat die bestehende Beschaffungsstrecke, Vergleiche, Revisionsrechte, den Pflichtgrund bei einer Ablehnung und den Block der nachträglichen Freigabe geprüft.
- Der Modellversuch mit freier Antwort nannte trotz korrekter Tool-Daten den falschen günstigsten Lieferanten. Im finalen lokalen Wiederholungslauf mit `qwen2.5:3b` akzeptierte das ERP die lesenden Tool-Aufrufe und formulierte die Antwort aus den Originaldaten. Die Bestellmenge wurde mit 168 Stück und Elbe Pumpenservice mit 2.024,40 EUR netto als günstigstes rechtzeitiges Angebot bestätigt.
- Bei fehlendem oder ungültigem Modellaufruf bleiben die ERP-Fakten sichtbar. Die Freigabe bleibt dem Einkauf vorbehalten.
- Playwright: 4 bestanden. Der Browser prüfte neben Bestellablauf und Erklärung auch Suche und Statusfilter, die begründete Ablehnung und ihre Anzeige für die Revision.
- Nach der Platzierung des KI-Assistenten neben dem Vorgangsstatus wurden der Angular-Build und alle vier Chromium-Tests erfolgreich wiederholt. Die lokale Vorführung lieferte das neue Bundle mit inhaltsbezogenem Dateinamen aus.
