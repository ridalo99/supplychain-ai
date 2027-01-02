# Zutatenplanung für Café und Pizzeria

Im Absatzimport heißt die Aktion „Zutatenbedarf berechnen“. Wähle „Pizzeria-Beispiel“ oder lade die [Pizzeria-CSV](../demo/pizzeria-verkaeufe.csv) hoch. Die enthaltenen Pizzaartikel aktivieren automatisch das Pizzeria-Profil.

Die CSV enthält 40 gültige Verkaufszeilen aus Nord und Süd für vier Pizzasorten. Eine Verkaufszeile kann mehrere verkaufte Pizzen enthalten.

## Artikel und Demo-Rezepturen

| Artikelnummer | Produkt | Hinterlegte Mengen pro Pizza |
| --- | --- | --- |
| PIZZA-01 | Margherita | 250 g Mehl, 100 g Mozzarella, 80 g Tomatensauce |
| PIZZA-02 | Salami | Basis wie Margherita und 40 g Salami |
| PIZZA-03 | Funghi | Basis wie Margherita und 60 g Champignons |
| PIZZA-04 | Prosciutto | Basis wie Margherita und 50 g Schinken |

Die Mengen sind synthetische Beispiele. Rezepte und Startbestände stehen in web/src/pos-preview.ts. Die vorhandenen CAFE-Artikel bleiben im CSV-Katalog.

## Einen Bedarf selbst nachrechnen

Zehn Margherita und fünf Salami benötigen 3.750 g Mehl, 1.500 g Mozzarella, 1.200 g Tomatensauce und 200 g Salami.

Bei 2.000 g Mehl auf Lager ergibt sich ein Bestellvorschlag von 1.750 g. Trage 4.000 g Lagerbestand ein. Der Bestellvorschlag fällt auf null. Ein Filialwechsel verwendet die Bestände und Verkäufe der gewählten Filiale.

Die Berechnung verwendet je Filiale den letzten gültigen UTC-Verkaufstag als Annahme für den nächsten Tag. Eindeutige gültige Verkaufszeilen zählen einmal. Artikel ohne zugeordnetes Rezept werden ausdrücklich angezeigt. Sicherheitsbestand, Lieferzugänge und eine statistische Gastro-Prognose sind zusätzliche Ausbauschritte.

## An den Einkauf übergeben

„An Einkauf senden“ speichert Bedarf, Bestand und die Zutatenbezeichnungen mit Einheiten als Snapshot. Der Einkauf sieht bei einer Pizzeria sechs Zutatenpositionen und kann den Vorschlag einmal freigeben oder ablehnen. Die Entscheidung bleibt beim Neuladen erhalten. Die bestehenden Café-Vorschläge ohne Zutatenmetadaten werden weiterhin mit ihren bisherigen drei Zutaten angezeigt.

Die Gastronomie-Freigabe speichert eine lokale Entscheidung. Bei aktivem ERPNext kann der Einkauf die Fehlmengen nach der Freigabe als Entwurf übergeben.

## Technische Umsetzung

Der CSV-Parser erkennt Artikel über den Katalog. ingredientPlan multipliziert Verkaufsmenge mit Rezeptmenge und zieht den Bestand ab. CafeInbox zeigt die im Snapshot gespeicherten Zutaten an. Spring Boot validiert die Zutaten, Mengen und Rollenrechte. Der bestehende Endpunkt /api/cafe-reviews bleibt für vorhandene Clients verfügbar. Die JSONB-Tabelle cafe_review speichert beide Formate.

Die Tests prüfen Pizza- und Café-Berechnung, Duplikate, Filialwechsel, Lagerkorrektur, mobile Darstellung und Übergabe an den Einkauf. PostgreSQL-Tests prüfen die alten Datenformate, sechs Zutaten, wiederholte Übermittlung, ungültige Daten und Rollenrechte.

## Ausgeführte Abnahme

- Angular-Produktionsbuild erfolgreich.
- 25 Java-Tests und 14 PostgreSQL-Integrationstests ohne Fehler oder übersprungene Tests.
- 14 Playwright-Browser-Tests erfolgreich, einschließlich Pizza-Zutaten, Bestandsänderung, Filialwechsel, gespeicherter Einkaufsfreigabe und bisherigen Café-Datensätzen.
- Die Beispiel-CSV wurde mit dem tatsächlichen CSV-Parser geprüft: 40 gültige Zeilen, zwei Filialen, vier Artikel, keine Fehler oder Duplikate.

Die Browserprüfungen liefen in einem getrennten Compose-Projekt mit zufällig erzeugten Testzugängen. Die PostgreSQL-Prüfungen verwenden Testcontainers.

## Assistent für Café und Pizzeria

Nach der Berechnung speichert „Entwurf speichern und KI-Assistent öffnen“ den aktuellen Stand der Filiale. Nur das erstellende Konto sieht diesen Entwurf unter „Vorgänge“. „An Einkauf senden“ übermittelt den gespeicherten Stand zur Prüfung. Auch nach der Entscheidung lässt sich der Assistent über den Eintrag öffnen.

Der Assistent erklärt Bedarf, Bestand und Fehlmengen anhand der gespeicherten Daten. Bei der Lieferantensuche nennt er Bezugsquellen und Vergleichskriterien. Er recherchiert keine aktuellen Marktpreise. Die Nutzung der NVIDIA-API ist optional.

Unter „Vorgänge“ öffnet sich die Bestellung nach der Freigabe im Abschnitt „Freigegebene Bestellungen“. Die Bestellliste zeigt nur Zutaten mit Fehlmengen. „Bestellung prüfen“ fragt den Assistenten nach den zu bestellenden und bei Anlieferung zu kontrollierenden Mengen. Die Freigabe löst keinen Lieferantenversand aus.

## Materialien und Lieferanten

„Lager & Bestände“ enthält die neun Rezeptzutaten im Bereich „Materialien · Café und Pizzeria“. In der Disposition oder im Lager die Filiale wählen, die gezählte Menge erfassen und die jeweilige Zeile speichern. Nicht erfasste Mengen bleiben unbekannt. Die Versionsprüfung verhindert, dass eine ältere Ansicht eine neuere Zählung überschreibt.

Im Absatzimport übernimmt „Filialbestand übernehmen“ die gespeicherten Werte für die ausgewählte Filiale. Fehlende Werte müssen ergänzt werden. Änderungen im Import verändern keine Zählung. Bereits gespeicherte Vorgänge behalten ihren ursprünglichen Stand.

Unter „Lieferanten“ lassen sich über „Artikel hinzufügen“ auch Zutaten dem jeweiligen Lieferanten zuordnen. Einkaufspreise und Mindestmengen beziehen sich auf Kilogramm, Liter oder Stück. Der Vergleich verwendet ganze Einkaufseinheiten. Der Lieferant für den ERPNext-Demoexport bleibt separat konfiguriert.
