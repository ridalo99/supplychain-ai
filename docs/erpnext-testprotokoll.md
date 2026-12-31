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

## Lauf mit ERPNext

Die reale Abnahme ist offen. Der Download des offiziellen ERPNext-Images v16.64.2 war möglich, das Entpacken scheiterte bei erschöpftem Mac-Speicher mit einem Docker-I/O-Fehler. Es wurde kein erfolgreicher API-Lauf gegen ERPNext bestätigt. Die HTTP-Vertragstests simulieren ERPNext-Antworten. Bootstrap und Live-Prüfskript wurden syntaktisch geprüft, ihre Ausführung gegen ERPNext ist offen.

## Abgrenzung

Der Testumfang bestätigt den hier beschriebenen Stand. Café-Vorschläge, dauerhafte Kassendatenübernahme, Keycloak und Cloud-Betrieb sind eigene Erweiterungen. Die ERPNext-Anbindung nutzt den bestehenden industriellen Freigabeablauf.
