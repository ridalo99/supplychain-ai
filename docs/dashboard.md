# Dashboard für Einkauf und Lager

Nach der Anmeldung öffnet **Dashboard** die Übersicht. Der direkte Einstieg ist über `/?ansicht=dashboard` möglich. Im sichtbaren Tab aktualisiert sich der Bericht minütlich. „Aktualisieren“ lädt die Werte sofort.

## In drei Schritten durch den Bericht

1. Im Einkauf **3 Monate**, **6 Monate** oder **12 Monate** auswählen. Der laufende Kalendermonat zählt mit. Unter „Industrie im Monatsverlauf“ zwischen Aufträgen, Stück und Netto wechseln. Ein Klick auf einen Balken zeigt die Monatswerte.
2. Unter **Handlungsbedarf** eine Artikelnummer öffnen. Im Lager die überfälligen Positionen prüfen, bevor neuer Bedarf ausgelöst wird.
3. **Excel-XML** exportiert eine SpreadsheetML-Datei mit den für die Rolle sichtbaren Tabellen. **Drucken / PDF** öffnet den Druckdialog des Browsers. Für eine PDF-Datei dort „Als PDF speichern“ wählen.

## Kennzahlen richtig lesen

Die Monatsauswahl betrifft die Freigaben. Die übrigen Karten verwenden den aktuellen Datenbestand.

| Kennzahl | Berechnung und Grenzen |
|---|---|
| Industrieaufträge | Freigaben aus dem Audit nach UTC-Monat. Eine Freigabe bestätigt weder den Wareneingang noch eine Rechnung. |
| Café und Pizzeria | Anzahl freigegebener Zutatenvorschläge nach Entscheidungsdatum. Nur Einkauf und Disposition sehen diese Werte. |
| Geschätzte Nettokosten | Freigegebene Stückzahl mal aktueller Angebotspreis des vorgesehenen Lieferanten. Die Abdeckung zeigt, für wie viele Aufträge ein Preis vorliegt. |
| Lagerwert | Physischer Industriebestand mal aktueller Bezugspreis. Fehlende Preise bleiben offen. |
| Warnungen | Frei ist der physische Bestand minus Reservierungen. Eine Warnung erscheint bei Erreichen oder Unterschreiten des Sicherheitsbestands oder bei ausstehenden Mengen nach dem Liefertermin. |
| Lieferanten | Erhaltene und bestellte Mengen für übertragene Industrieaufträge. Überfällig sind offene Aufträge nach dem Liefertermin. |
| Prognosefehler | Letzter gespeicherter Vergleich je Artikel. Der MAE misst die mittlere absolute Abweichung in Stück. Kleinere Werte sind besser. |
| Einsparpotenzial | Bis zu fünf günstigere Alternativen für offene Vorschläge. Der Vergleich berücksichtigt Mindestmengen und die geplante Lieferfrist. Die Beträge sind mögliche, noch nicht realisierte Einsparungen. |

Nur der Einkauf erhält Geldbeträge und Einsparpotenziale. Eine fehlende Bewertung erscheint als Strich. Frühere Rechnungsbeträge, ein vollständiger Lagerumschlag und historische Liefertermintreue lassen sich aus diesen Daten nicht zuverlässig bestimmen.

## Zusammenfassung und technische Prüfung

Der [Dashboard-Dienst](../erp/src/main/java/io/supplychain/assistance/Dashboard.java) liefert über `GET /api/dashboard` zwölf Monate und die aktuellen Karten. Die [Angular-Komponente](../web/src/dashboard.ts) filtert die Freigaben für die Anzeige und den Export.

Über `POST /api/dashboard/summary` berechnet der Server die Freigaben der letzten zwölf Kalendermonate, die überfällige Stückzahl und die Zahl kritischer Artikel. Die lokale KI schlägt einen Prüfschritt vor. Bei fehlender oder widersprüchlicher Antwort zeigt der Bericht eine gekennzeichnete ERP-Empfehlung. Dieser Aufruf verändert keine Bestellung.

Die [Browserprüfungen](../web/tests/dashboard.spec.ts) decken die Rollen Einkauf, Disposition und Revision ab. Die Ergebnisse stehen im [Testprotokoll](testprotokoll.md).
