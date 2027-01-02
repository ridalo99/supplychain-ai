# Domänenmodell und Datenbankentwurf

## Implementierter Lieferantenstamm

[Migration V9](../erp/src/main/resources/db/migration/V9__supplier_directory.sql) übernimmt die vorhandenen Namen aus Artikeln und Angeboten in `supplier_directory`. Die UUID bleibt bei Umbenennung erhalten. Der Firmenname ist unabhängig von Groß- und Kleinschreibung eindeutig. E-Mail und Telefon sind optional. Die Versionsnummer verhindert das Überschreiben einer zwischenzeitlichen Änderung.

Ein Lieferant kann je Artikel eine Kondition in `supplier_offer` hinterlegen. Eine Umbenennung aktualisiert Angebote und Artikelstamm in derselben Transaktion. Bestehende Vorschläge behalten ihren ursprünglichen Namen. Der Angebotsvergleich liest die aktuell gepflegten Konditionen.

## Gesprächsspeicher und Zutaten

[Migration V12](../erp/src/main/resources/db/migration/V12__guide_memory.sql) speichert auf Wunsch bis zu drei Frage-Antwort-Paare je Konto. Erneutes Speichern ersetzt den bisherigen Stand. „Speicher löschen“ entfernt die Zeile. Personen mit demselben Demokonto teilen diesen Speicher.

[Migration V13](../erp/src/main/resources/db/migration/V13__ingredient_catalog.sql) trennt die Rezeptzutaten in `ingredient` von Industrieartikeln in `product`. Je Zutat und Filiale hält `ingredient_stock` eine versionierte Zählung fest. Eine fehlende Zählung bedeutet unbekannten Bestand. Die Einkaufseinheiten stehen im Katalog, die Konditionen je Zutat und Anbieter in `ingredient_offer`. Die optionale Zuverlässigkeit in `supplier_directory` ist eine manuelle Bewertung.

Das [Dashboard](dashboard.md) liest die vorhandenen Tabellen ohne eigene Berichtstabelle. Änderungen an Bezugspreisen beeinflussen damit auch die Schätzungen für vergangene Monate.

## Erweitertes Zielmodell

Die SQL-Migration unter `erp/src/main/resources/db/migration/` setzt den Beschaffungskern um. Die folgenden Relationen spezifizieren die Erweiterungen und ihre Integritätsregeln. Bezeichner in dieser Spezifikation sind logische Tabellennamen.

| Eigentümer | Relation und wichtigste Felder | Integrität |
|---|---|---|
| Katalog | product(sku, name, unit, active), warehouse(id, code, timezone) | SKU und Lagercode eindeutig. Menge und Mengeneinheit müssen zum Artikel passen |
| Bestände | stock_balance(sku, warehouse_id, on_hand, reserved, version), stock_movement(id, sku, warehouse_id, delta, source_type, source_id, source_line, posted_at) | Bestandszeile je SKU/Lager. Bewegung fachlich eindeutig. Reserviert zwischen null und physischem Bestand gemäß Lagerregel |
| Geschäftspartner | customer(id, account_number, status), supplier(id, account_number, status), sourcing_rule(sku, supplier_id, warehouse_id, lead_days, minimum, lot_multiple) | Kontonummer je Partnertyp eindeutig. Lieferzeit, Mindestmenge und Losgröße positiv |
| Verkauf | sales_order(id, order_no, customer_id, currency, status, version), sales_order_line(order_id, line_no, sku, ordered, unit_price) | Eindeutige Belegnummer und Positionsnummer je Beleg. Bestätigung prüft Reservierung und Preis |
| Einkauf | purchase_order(id, proposal_id, order_no, supplier_id, warehouse_id, status, external_reference), purchase_order_line(order_id, line_no, sku, quantity, received) | Ein Einkaufsauftrag je genehmigtem Vorschlag. Externe Referenz je Zielsystem eindeutig. Wareneingang als idempotente Bewegung |
| Faktura | invoice(id, invoice_no, sales_order_id, currency, status, type, corrected_invoice_id), invoice_line(invoice_id, line_no, shipped_quantity, net_amount, tax_rate) | Unveränderliche ausgestellte Belege. Korrektur verweist auf Ursprungsrechnung. Beträge als NUMERIC und Währung ISO-Code |
| Import | import_batch(id, source_id, source_ref, content_digest, status, cutoff), sales_daily(source_id, sku, warehouse_id, sales_day, units, import_id) | Externe Batch-ID je Quelle eindeutig. Tageszeile je Quelle/SKU/Lager/Tag eindeutig. Konflikte über eine versionierte Korrektur verarbeiten |
| Forecast | forecast_run(id, sku, warehouse_id, input_version, model_version, cutoff, horizon, metrics), forecast_point(run_id, target_day, predicted_units) | Zieldatum nach Cutoff. Modellparameter, Datenversion und Evaluation reproduzierbar halten |
| Planung | proposal(id, forecast_id, sku, warehouse_id, snapshot_version, quantity, status), approval(id, proposal_id, proposal_version, action, actor_subject, reason, decided_at) | Freigabe bindet Angebotsversion. Bestandsposition und offene Zugänge bei Entscheidungszeit prüfen und bei Abweichung neue Version erfordern |
| Integration | outbox_event(id, aggregate_id, event_type, payload_version, payload, occurred_at, attempts, due_at, status), inbox_message(consumer, event_id, processed_at), external_mapping(target, external_reference, internal_id) | Event-ID dauerhaft stabil. Inbox-Eintrag atomar mit der Consumer-Wirkung. Payload beim Retry unverändert |
| Assistenz | knowledge_document(id, source, source_version, acl), knowledge_chunk(document_id, index, text, embedding_model, embedding) | Re-Indexierung bei Modellwechsel. ACL vor Rückgabe von Chunks prüfen |
| Audit | audit_entry(id, aggregate_type, aggregate_id, action, actor_subject, correlation_id, occurred_at, metadata) | Anhängen mit restriktiven Schreibrechten. Retention und Exporte separat verwalten |

## Zustände

```mermaid
stateDiagram-v2
  [*] --> PROPOSED
  PROPOSED --> APPROVED: Einkauf genehmigt positive Menge
  APPROVED --> APPROVED: Vorübergehender Zustellfehler
  APPROVED --> SENT: Externe Referenz gespeichert
  APPROVED --> FAILED: Permanenter Fehler oder Versuchslimit
  SENT --> [*]
  FAILED --> [*]
```

Der Ausbau ergänzt **REJECTED** und **SUPERSEDED** als fachliche Endzustände vor der Übertragung. Ein unklarer externer Status erhält eine Reconciliation-Aktion mit Abfrage der Partner-ID. Ein Wareneingang folgt dem separaten Lebenszyklus der Einkaufsbestellung.

## Rollen im Zielbild

| Rolle | Geschäftsrechte |
|---|---|
| Disposition | Import, Vorschlagsberechnung, Lesen der Bestands- und Forecast-Evidenz |
| Einkauf | Freigabe und Ablehnung von Vorschlägen in zugewiesenen Einkaufsbereichen |
| Lager | Bewegungen und Wareneingänge buchen |
| Verkauf | Kundenaufträge erfassen und freigeben gemäß Fachregel |
| Faktura | Rechnungen ausstellen und berichtigen |
| Revision | Audit und Belege lesen |
| Betrieb | Zustellung und Datensicherung überwachen, autorisierte Reconciliation durchführen |
| IdP-Administration | Identitäten und Rollenzuordnung verwalten |
