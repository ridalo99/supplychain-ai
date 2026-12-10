# Testprotokoll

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

## Geführte Demo und Vorgangslink

Geprüft am 9. Dezember 2026 mit der nativen lokalen Vorführung und einer getrennten Browser-Testinstanz.

- Angular-Produktionsbuild erfolgreich. 4 JUnit-, 5 pytest- und 4 Playwright-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung.
- Die geführte Demo lud Demodaten, berechnete den Vorschlag und zeigte einen Link mit der gespeicherten UUID. Der Rollenwechsel übernahm den Vorgang. Eine separate Einkaufssitzung öffnete denselben Vorgang über den Link.
- Der Chromium-Test simulierte bei der ersten Abfrage nach Freigabe eine ausstehende Bestätigung. Anschließend erschien die echte ERP-Referenz automatisch über die nächste Statusabfrage. Ein manueller Klick auf „Aktualisieren“ war im Test nicht nötig.
- „Demo starten“ in einem bereits geöffneten Vorschlag beginnt einen neuen, leeren Ablauf. KI-Assistent, Dateifehler und Revisionszugang wurden weiterhin geprüft.

## Importvorschau und konkrete Fehlermeldungen

Geprüft am 9. Dezember 2026 in der lokalen Demo und getrennten Testinstanz.

- Java-21-Maven-Build und Angular-Produktionsbuild erfolgreich. 7 JUnit-, 5 pytest- und 5 Playwright-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung.
- Der REST-End-to-End-Test prüfte konkrete Meldungen für ein Tagesduplikat, eine Lücke und eine negative Stückzahl. Anschließend bestanden Import und Replay, Forecast, Rollen, parallele Freigabe und ERP-Quittung.
- Der Browser zeigte für eine hochgeladene Datei 83 Tage sowie den Zeitraum 2025-09-01 bis 2025-11-23. Das ERP meldete den fehlenden 02.09.2025 und den Hinweis auf einen Eintrag mit null Stück. Die geführte Demo und der Rollenwechsel blieben grün.

## Einkaufswissen mit Quellen

Geprüft am 9. Dezember 2026 in der lokalen Demo und einer isolierten API- und Browser-Testinstanz.

- Java-21-Maven-Build und Angular-Produktionsbuild erfolgreich. 8 JUnit-, 5 pytest- und 6 Playwright-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung. Im ersten Browserlauf fehlte einmal die Importvorschau. Der Test wartet jetzt vor der Dateiauswahl auf das freigegebene Feld. Der vollständige Wiederholungslauf war erfolgreich.
- Flyway hat V5 auf die lokale Datenbank und V1 bis V5 auf ein frisches Testschema angewendet. Der REST-End-to-End-Lauf mit deaktiviertem Modell prüfte die Volltextsuche, die Originalquelle, die Rückmeldung ohne Treffer und weiterhin den Ablauf bis zur ERP-Quittung.
- Die Disposition erhielt für den vertraulichen Demo-Vermerk keine Treffer und beim direkten Quellenabruf HTTP 404. Der Einkauf konnte den Abschnitt abrufen. Der Chromium-Test prüfte die Originalquelle und den Rollenwechsel.
- Mit aktivem lokalem `qwen2.5:3b` wählte das Modell zur Frage nach verspäteter Lieferung `EINKAUF-01`, Version 1, Abschnitt 1. Das ERP antwortete im Modus `model` mit dem gespeicherten Originaltext. Ein gezielter JUnit-Test prüfte ungültige Werkzeugaufrufe und Quellennummern.

## Getrennte Arbeitsbereiche und Vorgangsansichten

Geprüft am 9. Dezember 2026 in der lokalen Demo und einer isolierten Browser-Testinstanz.

- Angular-Produktionsbuild erfolgreich. 8 JUnit-, 5 pytest- und 7 Chromium-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung. Ein erster Browserlauf erreichte noch das vorherige Bundle. Nach Aktualisierung lieferte die Demo auf Port 4200 das neue Bundle aus und der abschließende Browserlauf bestand vollständig.
- Chromium prüfte getrennte Ansichten, markierte Navigation, Tastaturfokus auf der neuen Seitenüberschrift, Browser-Zurück und -Vorwärts sowie die erhaltene Dateivorschau beim Zurückkehren. Ein direkter Importlink führte die Einkaufsrolle zur Vorgangsliste.
- Die geführte Demo wechselte beim Berechnen vom Import in die Bestellübersicht. Auf 375 Pixel Breite blieben Rollenwechsel, Freigabe und automatische ERP-Quittung erreichbar. Die Audit-Ansicht wurde nach Neuladen und erneuter Anmeldung über denselben Link wieder geöffnet.

## Aufgaben im Einkauf

Geprüft am 9. Dezember 2026 in der lokalen Demo und einer isolierten Browser-Testinstanz.

- Angular-Produktionsbuild erfolgreich. 8 JUnit-, 5 pytest- und 8 Chromium-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung. Die lokale Demo lieferte das neue Bundle aus.
- Ein Chromium-Test auf 375 Pixel Breite prüfte die Aufgabenfilter mit kontrollierten API-Daten, Bedienung per Tastatur, Suche, Leerzustände und das Aktualisieren der Anzahl nach einer Statusänderung.
- Der End-to-End-Test mit gespeichertem Vorschlag zeigte ihn im Freigabefilter. Nach der Ablehnung und Rückkehr zur Liste war er aus dem Freigabefilter verschwunden. Die Revision konnte die Begründung weiterhin im Audit lesen.

## Entscheidungsgrundlage mit Richtlinienauszug

Geprüft am 9. Dezember 2026 in der lokalen Demo und einer isolierten Chromium-Testinstanz.

- Angular-Produktionsbuild erfolgreich. 8 JUnit-, 5 pytest- und 8 Chromium-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung. Eine erste Browserprüfung behandelte zwei HTML-Elemente als zusammenhängenden Text. Die Prüfung verwendet nun den sichtbaren Text. Der vollständige Wiederholungslauf bestand.
- Der Browser zeigte im Pumpenbeispiel 168 Stück, Rhein Pumpentechnik als vorgesehenen Lieferanten und Elbe Pumpenservice mit 2.024,40 EUR netto als günstigstes rechtzeitiges Demo-Angebot. Auf dem mobilen Freigabebildschirm zeigte die Demo ohne erfasste Angebote eine entsprechende Meldung. Die Freigabe und automatische ERP-Quittung bestanden weiterhin.
- Der Browser öffnete aus der Erklärung den gespeicherten Abschnitt `EINKAUF-01/1/1`. Ein gezielter Aufruf über die lokale Demo bestätigte mit demselben Pumpenartikel den Modus `model`, das Modell `qwen2.5:3b` und das lesende Werkzeug `get_proposal_facts`. Der Originalauszug war über die autorisierte ERP-Schnittstelle abrufbar.

## Freigabe bestätigen und ERP-Quittung finden

Geprüft am 9. Dezember 2026 in der lokalen Demo und einer isolierten Chromium-Testinstanz.

- Angular-Produktionsbuild erfolgreich. 8 JUnit-, 5 pytest- und 9 Chromium-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung. Die lokale Demo lieferte das neue Bundle aus.
- Der End-to-End-Test prüfte den Freigabedialog auf 375 Pixel Breite. Der Tastaturfokus lag auf **Abbrechen**. Nach Escape kehrte er zum Auslöser zurück, ohne dass ein Freigabeaufruf gesendet wurde. Die Bestätigung löste genau einen Aufruf aus.
- Die Oberfläche zeigte zunächst die ausstehende Quittung und nach dem automatischen Statuswechsel die echte ERP-Referenz der Testbestellung. Chromium prüfte den Inhalt der Zwischenablage und den direkten Link zum Audit.
- Ein zusätzlicher Browser-Test mit kontrollierten API-Antworten prüfte den fehlgeschlagenen Zustand. Der Wiederholungsbutton adressierte denselben Vorgang und zeigte danach erneut den ausstehenden Quittungsstatus.

## Wareneingang und Bestandsbuchung

Geprüft am 9. Dezember 2026 mit der lokalen Demo und getrennten PostgreSQL-Schemata für REST- und Browser-Tests.

- Java-21-Maven-Build und Angular-Produktionsbuild erfolgreich. 8 JUnit-, 5 pytest- und 10 Chromium-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung. Der erste Browserlauf teilte Daten mit dem REST-Beschaffungstest. Dieser hatte das Pumpenbeispiel bereits vollständig geliefert. Der Gesamtlauf im separaten, frisch migrierten Browser-Schema bestand vollständig.
- Die REST-Suite prüfte Rollen, Buchung vor ERP-Zustellung, ungültige und zu hohe Stückzahlen, wiederholte Buchungs-IDs sowie zwei konkurrierende Restmengenbuchungen. Nach den Buchungen von 30, 137 und 1 Stück stieg der Bestand im Pumpenbeispiel von 140 auf 308. Der Rest war null und das Audit enthielt genau drei Wareneingänge.
- Chromium unterbrach die Antwort auf eine gespeicherte Teilbuchung, lud die Seite neu und wiederholte dieselbe Buchungs-ID. Eine zweite Lagerbewegung entstand erst bei der separat gebuchten Restlieferung. Nach vollständigem Eingang gab es genau zwei Audit-Einträge.
- Flyway migrierte frische Testschemata von V1 bis V6 und die vorhandene Demo von V5 auf V6. Die bestehende Demo-Bestellung über 303 Stück erhielt eine offene Wareneingangsposition von 303 Stück und zeigte weiterhin 45 Stück aktuellen Lagerbestand.

## Offene Wareneingänge, Vorgangssuche und Fragen zum Vorgang

Geprüft am 9. Dezember 2026 in getrennten PostgreSQL-Schemata für REST und Chromium sowie lesend in der lokalen Demo.

- Java-21-Maven-Build und Angular-Produktionsbuild erfolgreich. 10 JUnit-, 5 pytest- und 10 Chromium-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung. Die REST-Beschaffungsprüfung für Wareneingänge und konkurrierende Buchungen bestand ebenfalls.
- Die REST-Suite erstellte 26 neuere Vorgänge und fand den älteren offenen Wareneingang weiterhin in der neuen Arbeitsliste. Sie prüfte die zweite Ergebnisseite sowie die Suche nach Lieferant und ERP-Referenz.
- Chromium suchte nach einer ERP-Referenz, speicherte den Filter, sprang aus der Arbeitsliste zum Wareneingang und lud den gespeicherten Filter nach erneuter Anmeldung. Der vollständig gebuchte Vorgang erschien darin nicht mehr.
- REST und Chromium prüften den ermittelten Restbestand im Assistenten. Der REST-Test prüfte außerdem den Rollenfilter für den vertraulichen Demo-Vermerk. Im lokalen Modellbetrieb wählte das Modell `get_receiving_summary`. Die Antwort entsprach der direkt gelesenen offenen Menge derselben Bestellung.

## Lagerarbeitsplatz mit Artikelbestand und eigener Rolle

Geprüft am 9. Dezember 2026 in getrennten PostgreSQL-Schemata für REST und Chromium sowie lesend in der lokalen Demo.

- Java-21-Maven-Build und Angular-Produktionsbuild erfolgreich. 10 JUnit-, 5 pytest- und 10 Chromium-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung. Die Compose-Konfiguration bestand die Prüfung mit der Beispielumgebung.
- REST prüfte die Artikelsuche nach Namen, den Filter für offene Zugänge, den Abruf unbekannter Artikel und die Rechte von Lager, Einkauf, Disposition und Revision. Nach einer Teilbuchung von 30 Stück zeigte der Pumpenartikel 170 Stück physisch, 25 Stück reserviert und 318 Stück offene Zugänge über alle Bestellungen. Auf die geprüfte einzelne Bestellung entfielen davon noch 138 Stück.
- Der End-to-End-Test bei 375 Pixel Breite prüfte Artikelsuche, Lagerrolle und Sprung zur offenen Lieferung. Nach Wiederholung einer bereits gespeicherten Teilbuchung stand genau ein Zugang im Bestandsverlauf. Nach der Restbuchung verschwand die abgeschlossene Lieferung aus der Liste offener Zugänge. Die Bestandsbewegungen blieben mit Bestelllinks sichtbar.
- Die lokale Demo lieferte das aktualisierte Frontend aus. Das Konto `warehouse` konnte Bestände lesen und war zum Buchen berechtigt. Die bereits vorhandenen Demo-Bestände und Buchungen waren weiterhin abrufbar.

## Neue ERP-Oberfläche und Mobilnavigation

Geprüft am 9. Dezember 2026 mit der lokalen Demo und einem frischen Chromium-Testschema.

- Angular-Produktionsbuild erfolgreich. 10 Chromium-, 10 JUnit- und 5 pytest-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung. Der Browser prüfte die Rollenauswahl in der Anmeldung, den Tastaturfokus und den bestehenden Ablauf bis zum Wareneingang.
- Sichtprüfung von Anmeldung, Vorgangsliste und Lageransicht mit vorhandenen Demodaten. Bei 320 Pixeln ragte zunächst das lange Navigationslabel über den Rand. Kompakte Menütexte und eine getrennte Aktionszeile beheben das. Die Wiederholungsprüfung bestätigte 320, 375, 768 und 1440 Pixel ohne horizontalen Seitenüberlauf.
- Die lokale Demo auf Port 4200 lieferte das finale Frontend mit der neuen Navigation und den überarbeiteten Vorgangszeilen aus.

## KI-gestützter Lieferverzug-Check

Geprüft am 10. Dezember 2026 mit getrennten lokalen REST-, Browser- und Modelltests.

- Java-21-Maven-Build und Angular-Produktionsbuild erfolgreich. 13 JUnit-, 5 pytest- und 10 Chromium-Tests bestanden. pytest meldete die bestehende Starlette-/AnyIO-Warnung. Ein erster Browserlauf deckte eine um einen Tag verschobene Anzeige von Kalenderdaten auf. Die UI formatiert solche Werte jetzt ohne UTC-Umrechnung. Ein weiterer Lauf wurde durch fehlenden Speicherplatz unterbrochen. Der vollständige Abschlusslauf ohne Trace-Dateien war erfolgreich.
- Die REST-Suite prüfte die unveränderte Bestellung und den unveränderten Audit-Verlauf nach der Simulation. Im Pumpenbeispiel verschoben drei Tage die geplante Lieferung vom 30. November auf den 3. Dezember. Bis zum 30. November fehlten dadurch 168 Stück. Elbe Pumpenservice war die rechtzeitige Alternative. Die Tests verifizierten Berechtigungen, ungültige Tage und den Originalabschnitt der Einkaufsrichtlinie.
- Das lokal konfigurierte Qwen-Modell wählte `simulate_delivery_delay` mit der bestätigten Tageszahl. Java verweigert Modellparameter mit fremden IDs oder abweichender Tageszahl und verwendet bei ungültiger Modellantwort die ERP-Berechnung.

## Lieferscheinnummer und Gegenbuchung

Geprüft am 10. Dezember 2026 mit getrennten lokalen REST- und Browser-Tests sowie der vorhandenen Demo-Datenbank.

- Java-21-Maven-Build und Angular-Produktionsbuild erfolgreich. 13 JUnit-, 5 pytest- und 10 Chromium-Tests bestanden. Beide REST-Läufe bestanden ebenfalls. pytest meldete die bestehende Starlette-/AnyIO-Warnung.
- Der REST-Test prüfte Pflichtangabe und Duplikatschutz für neue Lieferscheine, fehlende Berechtigung und Begründung, zu hohe Korrekturen und Wiederholungen mit derselben Korrektur-ID. Zwei gleichzeitige Gegenbuchungen über je 20 Stück konkurrierten um ursprünglich 30 Stück. Genau eine wurde gespeichert. Der Bestand sank nach der Korrektur von 308 auf 288 und die Bestellung hatte wieder 20 Stück offen. Der Artikelverlauf enthielt genau eine negative Bewegung mit Original-ID, Lieferscheinnummer und Grund.
- Chromium erfasste eine Teil- und Restlieferung mit Lieferscheinnummern. Nach der Korrektur erschienen zwei Stück wieder als offen und der Bestandsverlauf zeigte −2 Stück mit Verweis auf die unveränderte Originalbuchung über +10 Stück.
- Flyway legte die Tabellen und Historienansicht in frischen Tests von V1 bis V7 an und migrierte die lokale Demo von V6 auf V7. Eine vorhandene Originalbuchung blieb ohne nachträglich erfundene Lieferscheinnummer abrufbar.
