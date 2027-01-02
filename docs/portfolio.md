# SupplyChain AI im Bewerbungsportfolio

## Fünf Minuten für die Live-Demo

1. **Ausgangslage** – Ein Artikel könnte vor dem Eintreffen neuer Ware knapp werden. Als Disposition die vorbereitete Absatzreihe laden und den Vorschlag berechnen.
2. **Entscheidung** – Bestand, Forecast-Horizont, Bestellmenge und den Vergleich zur Baseline zeigen. Die Menge aus den angezeigten Werten herleiten.
3. **Kontrolle** – Zur Einkaufsrolle wechseln, den Vorgang freigeben und zeigen, wer die Freigabe erteilt hat.
4. **Integration** – Externe Bestellreferenz und Audit öffnen. Erklären, wie die stabile Bestell-ID bei einer verlorenen Partnerantwort wirkt.
5. **Dashboard** – Zwischen drei und zwölf Monaten wechseln, eine Warnung bis zum Lagerartikel verfolgen und die Preisabdeckung erklären.
6. **Qualität** – Testprotokoll und CI-Workflow öffnen. Den Unterschied zwischen einer echten Rollenprüfung im Backend und einer ausgeblendeten Aktion im Browser erläutern.

## Zwei vertiefende Beispiele

- **KI und Beschaffung** – Im Absatzimport das Beschaffungsbeispiel für PMP-450 laden. Unter **Bedarf und Angebote prüfen** nach dem Einfluss der Mindestmenge fragen. Für 168 benötigte Stück verlangt Neckar die Abnahme von 200 Stück. Das sind 32 Stück Überbestand. Die Konditionen mit der KI-Antwort abgleichen.
- **Lieferantenverwaltung** – Als Einkauf die Konditionen eines Testlieferanten erfassen und im Vergleich prüfen. Eine veraltete Bearbeitung wird über die Versionsnummer erkannt. Eine Freigabe verändert die Bestellmenge nicht automatisch auf die Mindestmenge eines Vergleichsangebots.

## Belege nach Einstiegsrolle

| Rolle | Zeigbarer Projektbeleg | Gesprächspunkt |
|---|---|---|
| Java / Backend | Spring Boot, PostgreSQL, Flyway, JUnit, Outbox und Audit | Transaktionsgrenzen, konkurrierende Freigaben und Datenbank-Constraints |
| Angular / Fullstack | Responsiver Arbeitsplatz, typisierte API, Rollenwechsel und Fehlerzustände | Wie der Browser den Prozessstatus vom ERP bezieht und Fehler sichtbar macht |
| ERP / IT-Consulting | Durchgängiger Beschaffungsvorgang, Prozess- und Datenmodell | Regeln für Fehlmengen, Rollen und Partnerverantwortung aus Fachanforderungen ableiten |
| Data Engineering | Validierte Zeitreihe, Datenlückenprüfung, Import-Idempotenz und persistierte Prognose-Evidenz | Duplikate, explizite Nullabsätze und Herkunft der Eingabedaten |
| Generative KI | Ollama, Tool Calling, Gesprächskontext und getrennte Analysen von Bedarf und Angeboten | Welche Plausibilitätsprüfungen greifen und wo eine fachliche Kontrolle nötig bleibt |
| ML / AI Engineering | Python-Service, saisonale Baseline und zeitbasierter Holdout | Datenleckage vermeiden und entscheiden, wann ein einfaches Modell vorzuziehen ist |
| Systemintegration | REST-Sandbox, Wiederholungen, stabile externe Referenz und Audit | Zustellgarantien bei Timeout nach erfolgreicher Annahme |
| DevOps | Compose, versionierte Datenbankmigration und GitHub-Actions-Workflow | Lokale Reproduzierbarkeit, sichere Konfiguration und Fehlerdiagnose |
| QA | JUnit, pytest, API- und Playwright-Szenarien | Von fachlichen Akzeptanzkriterien zu prüfbaren Normal-, Fehler- und Konkurrenzfällen |

## Formulierung für den Lebenslauf

**SupplyChain AI | Eigenprojekt · Java 21, Spring Boot, Angular, Python, FastAPI, PostgreSQL, Docker**

- Entwickelte eine Beschaffungsanwendung mit Bedarfsprognose, Lieferantenverwaltung, rollenbasierten Freigaben und Wareneingang.
- Integrierte einen lokalen LLM-Assistenten mit Ollama und vier lesenden Werkzeugen für Bestellvorschläge, Lieferverzug, Wareneingänge und Richtlinien. Ergänzte Rückfragen und einen Vergleich von Lieferantenangeboten.
- Implementierte eine wiederholbare ERP-Übertragung per Transactional Outbox und prüfte den Ablauf mit JUnit, pytest und Playwright.

- Entwickelte ein rollenabhängiges BI-Dashboard mit monatlichen Freigaben, Lagerwertschätzungen, Prognosefehlern und Excel-Export. Ergänzte eine KI-gestützte Werkzeugauswahl für bereichsübergreifende Fragen.

## Im Gespräch präzise einordnen

Die Anwendung verarbeitet synthetische Daten. Der Bestellprozess wurde gegen die lokale Sandbox und eine ERPNext-Demofirma getestet. Die vertiefte Beschaffungsprüfung kombiniert zwei fachliche Analysen in einer dritten Modellanfrage. Die Reihenfolge ist vorgegeben. Die optionale NVIDIA-Anbindung wurde mit Nemotron 3.5 Lightning anhand eines synthetischen Bestellvorschlags live getestet. Ein systematischer Modellvergleich, autonome Agenten, produktiver ERP-Betrieb und messbare Einsparungen sind keine belegten Projektergebnisse.
