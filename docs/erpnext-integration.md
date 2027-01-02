# ERPNext – freigegebene Vorschläge als Bestellentwurf übergeben

Die vorhandene Spring-Boot-Outbox übergibt freigegebene Vorschläge an ein OrderGateway. Standardmäßig nutzt es den bisherigen Sandbox-Vertrag. Mit supplychain.erp.provider=erpnext übernimmt ErpNextGateway die Übersetzung zur ERPNext-REST-API. Freigabe, Warteschlange und Audit nutzen die bestehende Datenbank.

```mermaid
flowchart LR
    UI[Angular] --> Java[Spring Boot: Einkauf und Freigabe]
    Java --> DB[(PostgreSQL: Vorschlag, Audit, Outbox)]
    DB --> Delivery[Bestehender Outbox-Dispatcher]
    Delivery --> Gateway[OrderGateway]
    Gateway --> Sandbox[SandboxGateway: lokaler Partner]
    Gateway --> ERPNext[ErpNextGateway: Purchase Order im Entwurf]
```

## Vertrag

Ein Vorschlag enthält UUID, Artikelkennung, Lieferantenkennung und Menge. Der Adapter ordnet lokale Artikel- und Lieferantenkennungen explizit den ERPNext-Stammdaten zu. Fehlende Zuordnungen liefern einen endgültigen Fehler. ERPNext ermittelt die weiteren Standardwerte aus seinen Stammdaten. Der Adapter überträgt keinen im SupplyChain-Projekt ausgehandelten Preis. Preise und Termine müssen im ERPNext-Entwurf geprüft werden. Der Liefertermin ist zunächst heute plus sieben Tage in UTC.

Vor dem Anlegen sucht der Adapter nach custom_supplychain_id. Dieses Feld muss auf Purchase Order in ERPNext als eindeutig eingerichtet sein. Das Bootstrap-Skript setzt diese Eigenschaft. Die Datenbank-Eindeutigkeit im Zielsystem verhindert konkurrierende Neuanlagen derselben Referenz.

Ein neuer Purchase Order wird mit docstatus=0 angelegt. Anschließend liest der Adapter ihn zurück und vergleicht Referenz, Firma, Lieferant, Artikel, Menge und Entwurfsstatus. Erst danach erhält die Outbox die ERP-Dokumentnummer und setzt den vorhandenen Vorschlag auf SENT. SENT bedeutet hier: Entwurf im Zielsystem bestätigt. Café und Pizzeria verwenden eine getrennte manuelle Übergabe nach der Freigabe.

Nach einem unklaren Schreibfehler wird die Referenz erneut gesucht. Eine Wiederholung nutzt denselben passenden Entwurf. Widersprüche, mehrere Referenzen oder ein inzwischen eingereichtes Dokument ergeben HTTP 409 und benötigen Abgleich. Der bestehende Dispatcher behandelt 409 endgültig und Transport- sowie 5xx-Fehler mit seinen vorhandenen Wiederholungen.

## Lokal starten

ERPNext liegt in einem eigenen Compose-Projekt mit eigenen Volumes. Die bestehende SupplyChain-Datenbank wird weiterverwendet.

1. In integration/erpnext/local/private.env zwei zufällige Werte als ERPNEXT_DB_PASSWORD und ERPNEXT_ADMIN_PASSWORD speichern. Den Ordner local aus Git ausschließen.
2. Im Projektverzeichnis ausführen:

```sh
docker compose -p sc-erpnext --env-file integration/erpnext/local/private.env -f integration/erpnext/compose.yaml up -d
docker compose -p sc-erpnext --env-file integration/erpnext/local/private.env -f integration/erpnext/compose.yaml logs setup
```

3. Nach erfolgreicher Anlage das Bootstrap ausführen. Bei der Erstanlage enthält dessen JSON-Antwort einen API-Token. Wiederholte Aufrufe erhalten bestehende Schlüssel und geben kein Secret erneut aus. Nur den Tokenwert in der privaten Datei integration/erpnext/local/api-token speichern und den Zugriff auf den Dateibesitzer beschränken.

```sh
docker compose -p sc-erpnext --env-file integration/erpnext/local/private.env -f integration/erpnext/compose.yaml exec -T backend bench --site frontend execute frappe.sc_bootstrap.run
```

4. Die ERPNext-Werte aus integration/erpnext/.env.example in eine Kopie deiner vorhandenen privaten SupplyChain-Konfiguration übernehmen. Die Zuordnungen an die tatsächlich gewählten Demo-Artikel und Lieferanten anpassen.
5. Mit demselben SupplyChain-Projektnamen wie bisher das ERP-Backend neu starten und das zusätzliche Compose-Overlay verwenden:

```sh
docker compose -p DEIN_BISHERIGES_PROJEKT --env-file DEINE_PRIVATE_KONFIGURATION -f compose.yaml -f compose.erpnext.yaml up -d --build erp
```

ERPNext ist unter http://127.0.0.1:18080 erreichbar. Der Adapter bekommt den Token über eine gemountete Secret-Datei. Der lokale ERPNext-Stack enthält die Dienste für Dokumenten-API und Oberfläche. Hintergrund-E-Mail und zeitgesteuerte Aufgaben sind für diesen Entwurfsablauf nicht eingerichtet.

## Selbst prüfen und erklären

Erzeuge einen neuen industriellen Einkaufsvorschlag für den zugeordneten Artikel und Lieferanten. Melde dich als Einkauf an und gib ihn frei. Kontrolliere die ERP-ID in der Anwendung und denselben Entwurf unter Purchase Order in ERPNext. Vergleiche Firma, Lieferant, Artikel und Menge. Wiederhole eine fehlgeschlagene Übertragung und kontrolliere, ob dieselbe ERP-ID erhalten bleibt.

Erkläre im Interview: Die fachliche Freigabe erzeugt atomar einen Outbox-Eintrag. Der Adapter übersetzt Stammdaten und prüft das Zielsystem. Die stabile UUID verbindet lokalen Vorschlag und ERP-Entwurf. Ein HTTP-Timeout allein beweist weder Erfolg noch Fehlschlag. Deshalb wird vor einer Wiederholung zuerst die Referenz abgeglichen.

## Tests und Quellen

Die Java-Tests verwenden einen echten lokalen HTTP-Testserver mit simulierten ERPNext-Antworten. Sie prüfen Anlegen und Rücklesen, Wiederholung, Annahme mit Fehlerantwort, Ausfall und Wiederholung, Datenkonflikte, eingereichte Dokumente, fehlende Zuordnung, ungültige Antworten, mehrdeutige Referenzen und fehlendes Rücklesen. Zusätzlich prüft ein Test den bestehenden PUT-Vertrag der Sandbox.

Ein erfolgreicher Vertragstest bestätigt noch keinen erfolgreichen Lauf mit einer ERPNext-Installation. Die tatsächlichen Abnahmen werden im Testprotokoll ergänzt.

- [Frappe REST API](https://docs.frappe.io/framework/user/en/api/rest)
- [ERPNext Purchase Order](https://docs.frappe.io/erpnext/purchase-order)
- [ERPNext Custom Field](https://docs.frappe.io/erpnext/custom-field)
- [Offizielles Docker-Beispiel](https://github.com/frappe/frappe_docker/blob/main/pwd.yml)


## Abgenommene lokale Demo

Die getrennte SupplyChain-Demo verwendet lokal Port 4204, ERPNext Port 18080. Der geprüfte Vorgang ist 2171617c-7fdb-4b66-a267-fbeaa9d07bc4, ERP-Entwurf PUR-ORD-2026-00001. Konkrete Zugangsdaten werden privat auf dem Entwicklungsgerät verwaltet.

Die Details der echten Abnahme stehen im [Testprotokoll](erpnext-testprotokoll.md). Für eine neue Installation gelten die oben beschriebenen Compose-Schritte.

## Gastronomie und erweiterter Demokatalog

Nach dem Bootstrap ergänzt dieser Befehl in der lokalen Demofirma Testlieferanten, Artikel und Einheiten. Er setzt den Compose-Projektnamen sc-erpnext voraus.

```sh
docker exec -i -w /home/frappe/frappe-bench/sites sc-erpnext-backend-1 ../env/bin/python - < integration/erpnext/demo_catalog.py
```

Beim Start des ERP-Dienstes zusätzlich `--env-file integration/erpnext/catalog.env.example` und `-f compose.erpnext.yaml` verwenden. ERPNEXT_TOKEN_FILE muss auf die private Tokendatei zeigen. Diese Zuordnungen sind ausschließlich für die lokale Demofirma gedacht.

Der Einkauf kann unter Vorgänge eine freigegebene Gastronomie-Bestellung über „An ERPNext übergeben“ exportieren. Alle positiven Fehlmengen gehen als einzelne Positionen in einen gemeinsamen Entwurf für den konfigurierten Lieferanten mit Schlüssel `gastronomy`. Stammdaten müssen g, ml bzw. Nos als Bestelleinheit verwenden. Die Rückprüfung vergleicht auch die Einheiten. Der Vorgang bleibt bis zur Bestätigung wiederholbar. Die gespeicherte Referenz wird erneut zurückgegeben. Änderungen oder Stornierungen im Zielsystem werden anschließend nicht synchronisiert.

Neue Anbieter aus der Websuche erhalten keine automatische ERPNext-Zuordnung. Kontakte, Konditionen und Zuordnungen vor Übernahme prüfen.
