# Deine erste Übung mit ERPNext

Ziel ist, einen Einkaufsvorschlag von SupplyChain bis zum Bestellentwurf im ERP zu verfolgen.

## 1. Was ERPNext übernimmt

Ein ERP verwaltet zusammenhängende Unternehmensprozesse und Stammdaten. Für diese Übung nutzt du nur den Einkauf. Die Firma, der Lieferant und der Artikel müssen im ERP existieren, bevor ein Bestellentwurf mit diesen Referenzen angelegt wird.

Dein Spring-Boot-Backend berechnet und verwaltet Vorschläge. ERPNext nimmt den freigegebenen Vorschlag als Purchase Order mit Status Draft auf. Eine Freigabe in deiner Anwendung und das verbindliche Einreichen einer Bestellung im ERP sind zwei getrennte Zustandsübergänge.

## 2. Die Zuordnung lesen

Öffne integration/erpnext/.env.example. Die linke Seite der Zuordnung ist der Schlüssel im SupplyChain-Projekt. Die rechte Seite ist der Schlüssel in ERPNext.

Beispiel: Nord Industriebedarf wird für die synthetische Übung SupplyChain Demo Supplier zugeordnet. In einer echten Schnittstelle muss dieser Zusammenhang fachlich geprüft werden.

Beantworte selbst: Was sollte passieren, wenn der Artikel BRG-6205 im Zielsystem umbenannt wurde? Der Adapter braucht eine aktualisierte, geprüfte Zuordnung.

## 3. Den Code verfolgen

Lies diese Dateien in dieser Reihenfolge:

1. delivery/Delivery.java findet einen wartenden Outbox-Eintrag, ruft gateway.send auf und speichert die ERP-Referenz.
2. delivery/OrderGateway.java beschreibt den kleinen gemeinsamen Vertrag.
3. delivery/SandboxGateway.java verwendet den bisherigen lokalen PUT-Endpunkt.
4. delivery/ErpNextGateway.java sucht zuerst die Vorgangs-ID, ordnet Stammdaten zu, legt einen Entwurf an und liest ihn zurück.

Suche in ErpNextGateway die Methoden send, find und verify. Zeige an jeder Stelle, welcher HTTP-Aufruf entsteht und welche Daten geprüft werden.

## 4. Wiederholungen erklären

Denke dir einen Netzwerkabbruch nach dem Speichern im ERP, aber vor der Antwort aus. Die lokale Anwendung kennt den Ausgang dann noch nicht.

Beim nächsten Versuch sucht der Adapter nach custom_supplychain_id. Ein passender Entwurf liefert dieselbe ERP-ID zurück. Eine abweichende Menge oder ein anderer Artikel benötigt einen manuellen Abgleich. Der eindeutige Index in ERPNext verhindert zwei Datensätze mit derselben Vorgangs-ID auch bei parallelen Übertragungen.

Ändere keinen echten Beleg für diese Übung. Die automatisierten Tests zeigen den Konflikt mit einer geänderten Menge.

## 5. Dein eigener Nachweis

Notiere nach deinem Test:

- UUID des lokalen Vorschlags.
- Artikel und Menge.
- Lokaler Lieferant und ERPNext-Lieferant.
- ERP-Dokumentnummer und Entwurfsstatus.
- Welcher Eintrag in der Historie die Übergabe bestätigt.

Erkläre anschließend frei: „Ich habe einen freigegebenen Beschaffungsvorschlag per REST als ERPNext-Entwurf übertragen. Dafür habe ich Stammdaten zugeordnet und die Bestätigung zurückgelesen. Wiederholungen werden über eine stabile Vorgangs-ID abgeglichen.“

Beschreibe im Interview konkret die Teile, die du selbst getestet und verstanden hast. Die Implementierung dieses Adapters entstand mit KI-Unterstützung.
