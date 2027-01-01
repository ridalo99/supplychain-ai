package io.supplychain.assistance;

import com.fasterxml.jackson.databind.JsonNode;
import io.supplychain.assistance.ProposalExplanation.Facts;
import io.supplychain.sourcing.SupplierOffers.Offer;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

/** Both reviewers work on the same proposal snapshot. Only Java selects and prices offers. */
final class ProcurementReview {
    record Evidence(String planning, String sourcing, boolean surplus) {}

    static Evidence collect(Facts facts, JsonNode forecast) {
        var stock = facts.inventoryPosition();
        String planning = "Bedarf aufgerundet: %d Stück. Bestand bei Planung: %d Stück. Bestellvorschlag: %d Stück."
            .formatted((long) Math.ceil(facts.demand()), facts.onHand(), facts.quantity());
        if (stock != null && stock.isObject()) {
            planning += " Reserviert: %d Stück. Sicherheitsbestand: %d Stück. Erwarteter Zugang: %d Stück."
                .formatted(stock.path("reserved").asInt(), stock.path("safetyStock").asInt(), stock.path("inbound").asLong());
        }
        var evaluation = forecast.path("evaluation");
        var selected = evaluation.path("selected").path("mae");
        var baseline = evaluation.path("baseline").path("mae");
        if (selected.isNumber() && baseline.isNumber()) {
            planning += String.format(Locale.GERMANY,
                " Mittlerer absoluter Fehler im Testzeitraum: Modell %.2f Stück, Vergleich %.2f Stück.",
                selected.doubleValue(), baseline.doubleValue());
        } else {
            planning += " Keine Testwerte zur Prognosequalität verfügbar.";
        }
        String sourcing = "Geplant: %s, %d Stück, Lieferzeit %d Tage. "
            .formatted(facts.plannedSupplier(), facts.quantity(), facts.leadDays());
        if (facts.quantity() == 0) return new Evidence(planning, "Kein Bestellbedarf. Kein Angebotsvergleich.", false);
        var timely = facts.offers().stream().filter(Offer::withinHorizon)
            .sorted(Comparator.comparing(Offer::netTotal).thenComparingInt(Offer::leadDays).thenComparing(Offer::supplier))
            .limit(3).toList();
        sourcing += timely.isEmpty() ? "Kein rechtzeitiges Vergleichsangebot hinterlegt."
            : "Günstigste rechtzeitige Vergleichsangebote nach Nettosumme: " + timely.stream()
                .map(o -> String.format(Locale.GERMANY, "%s: %d Stück, davon %d über Bedarf, %d Tage, %.2f EUR netto",
                    o.supplier(), o.orderQuantity(), o.orderQuantity() - facts.quantity(), o.leadDays(), o.netTotal()))
                .collect(Collectors.joining(" / ")) + ".";
        if (timely.size() > 1) {
            var cheapest = timely.getFirst();
            var next = timely.get(1);
            sourcing += String.format(Locale.GERMANY, " Nettovorteil von %s gegenüber %s: %.2f EUR.",
                cheapest.supplier(), next.supplier(), next.netTotal().subtract(cheapest.netTotal()));
        }
        boolean surplus = !timely.isEmpty() && timely.getFirst().orderQuantity() > facts.quantity();
        if (surplus) {
            var cheapest = timely.getFirst();
            sourcing += " Achtung: Das günstigste Angebot von %s führt zu einem Überbestand von %d Stück."
                .formatted(cheapest.supplier(), cheapest.orderQuantity() - facts.quantity());
        }
        long late = facts.offers().stream().filter(o -> !o.withinHorizon()).count();
        if (late > 0) sourcing += " Wegen verspäteter Lieferung ausgeschlossen: " + late + ".";
        return new Evidence(planning, sourcing, surplus);
    }

    static String checked(boolean surplus, String answer) {
        if (!surplus || answer == null) return answer;
        String text = answer.toLowerCase(Locale.GERMAN);
        if (!text.contains("überbestand") || text.contains("kein") || text.contains("exakt")) return null;
        return answer;
    }

    interface Analyst {
        String assess(String role, String question, String context, String evidence);
    }

    static ProposalAssistant.Reply run(String question, Evidence data, Analyst analyst) {
        var planning = new ProposalAssistant.Finding("Bedarf und Bestand", data.planning(),
            analyst.assess("Erkläre die Deckung der Bedarfslücke anhand von Bestand und Bestellmenge. Keine eigenen Rechnungen.",
                question, data.planning(), data.planning()));
        boolean surplus = data.surplus();
        String constraint = surplus ? " Nenne ausdrücklich den Überbestand beim günstigsten Angebot." : "";
        var sourcing = new ProposalAssistant.Finding("Lieferanten und Kosten", data.sourcing(),
            checked(surplus, analyst.assess("Vergleiche die Lieferanten qualitativ ohne Zahlen. Wer bietet welchen Vorteil bei Preis, Menge und Lieferzeit?" + constraint,
                question, data.sourcing(), data.sourcing())));
        String facts = data.planning() + "\n" + data.sourcing();
        String context = facts + "\nUnverbindliche Hinweise aus den Fachprüfungen:";
        for (var finding : List.of(planning, sourcing)) {
            if (finding.analysis() != null) context += "\n" + finding.title() + ": " + finding.analysis();
        }
        String summary = checked(surplus, analyst.assess("Beantworte die Frage aus Sicht des Einkaufs. Verbinde Bedarf und Beschaffung. "
            + "Erkläre den wichtigsten belegten Zielkonflikt in zwei kurzen Sätzen ohne Zahlen. Der Bedarf gehört dem Einkauf, nicht dem Lieferanten." + constraint,
            question, context, facts));
        return new ProposalAssistant.Reply("review_procurement", summary == null ? "facts" : "model",
            facts, "forecast", null, null, summary, List.of(planning, sourcing));
    }
}
