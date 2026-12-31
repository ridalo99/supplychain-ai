# Testprotokoll der ERPNext-Erweiterung

## Ausgeführt

Java 21, Maven 3.9.9 und PostgreSQL 17 in Testcontainers. Ausführung in einer separaten Quellkopie mit den bisherigen lokalen Änderungen und der neuen Anbindung.

```sh
mvn -o -B -f erp/pom.xml -Ppostgres-it verify
```

- 25 Java-Tests bestanden, keine Fehler und keine übersprungenen Tests.
- Davon 11 neue ERPNext-Vertragstests mit lokalem HTTP-Server, einschließlich eines echten Read-Timeouts nach Annahme.
- Ein zusätzlicher Test bestätigt den bisherigen Sandbox-PUT-Vertrag.
- Fünf bestehende PostgreSQL-Integrationstests bestanden, keine übersprungenen Tests.
- Spring Boot startete für die PostgreSQL-Tests mit dem standardmäßig aktiven SandboxGateway.
- Beim Abbau des PostgreSQL-Testcontainers meldete Hikari geschlossene Verbindungen. Maven verify endete erfolgreich.

## Lauf mit ERPNext 15.129.5

Der erste Installationsversuch mit ERPNext 16 scheiterte beim Entpacken wegen erschöpftem Mac-Speicher. Nach der freigegebenen Docker-Bereinigung lief die kleinere offizielle Version 15.129.5 erfolgreich mit MariaDB 10.6. Es wurden ausschließlich synthetische Stammdaten angelegt.

- Absatzimport mit 84 Tageswerten und Prognose in einer getrennten SupplyChain-Datenbank erfolgreich.
- Artikel BRG-6205, Lieferant Nord Industriebedarf, Vorschlagsmenge 303 Stück.
- Freigabe mit Planungskonto lieferte HTTP 403, mit Einkaufskonto erfolgreich.
- Vorgang 2171617c-7fdb-4b66-a267-fbeaa9d07bc4 wurde als PUR-ORD-2026-00001 übertragen.
- Rückgelesener Entwurf hat docstatus=0 und passende Firma, Lieferant, Artikel und Menge.
- Zwei wiederholte Freigaben lieferten dieselbe ERP-ID. Die Suche im echten ERPNext ergab genau einen Entwurf.
- Ein direkter Versuch, dieselbe Vorgangs-ID erneut anzulegen, wurde von ERPNext mit HTTP 417 abgelehnt. Danach blieb genau ein passender Entwurf vorhanden.
- Wiederholter Bootstrap erhält den API-Schlüssel und rotiert das Secret nicht. Die installierte Frappe-Version speichert API-Secrets gehasht, deshalb gibt der Bootstrap ein Secret nur bei der Erstanlage zurück.
- SupplyChain-Weboberfläche und ERPNext-Anmeldeseite antworteten mit HTTP 200.
- GitHub Actions für Commit 67d7199 erfolgreich einschließlich Java-Build, Forecast-, API-, Browser-, Einkaufs- und Partner-Recovery-Tests.

[Erfolgreicher GitHub-Actions-Lauf](https://github.com/ridalo99/supplychain-ai/actions/runs/53032011670)

## Abgrenzung

Der Testumfang bestätigt den hier beschriebenen Stand. Café-Vorschläge, dauerhafte Kassendatenübernahme, Keycloak und Cloud-Betrieb sind eigene Erweiterungen. Die ERPNext-Anbindung nutzt den bestehenden industriellen Freigabeablauf.
