package io.supplychain.assistance;

import com.fasterxml.jackson.databind.JsonNode;
import io.supplychain.HttpClients;
import io.supplychain.sourcing.SupplierOffers.Offer;
import java.text.NumberFormat;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Service
public class ProposalExplanation {
    private static final String TOOL = "get_proposal_facts";
    private static final List<String> FOCUS = List.of("quantity", "delivery", "suppliers");
    private static final List<?> TOOLS = List.of(Map.of(
        "type", "function",
        "function", Map.of(
            "name", TOOL,
            "description", "Read facts for the already open procurement proposal and focus its explanation.",
            "parameters", Map.of("type", "object", "additionalProperties", false,
                "properties", Map.of("focus", Map.of("type", "string", "enum", FOCUS)))
        )
    ));

    private final String model;
    private final RestClient ollama;

    ProposalExplanation(RestClient.Builder builder,
                        @Value("${ERP_OLLAMA_MODEL:}") String model,
                        @Value("${ERP_OLLAMA_URL:http://127.0.0.1:11434}") String url) {
        this.model = model;
        this.ollama = HttpClients.internal(builder, url, Duration.ofSeconds(20));
    }

    public record Facts(String sku, int quantity, int onHand, int leadDays, String plannedSupplier,
                        JsonNode inventoryPosition, double demand, String cutoff, List<Offer> offers) {}

    public record Result(String mode, String model, String tool, String interpretation, Facts facts) {}

    public Result explain(Facts facts) {
        if (model.isBlank()) return factsOnly(facts);
        var messages = List.of(
            Map.of("role", "system", "content", """
                Du erklärst einen bestehenden ERP-Beschaffungsvorschlag auf Deutsch.
                Rufe zuerst get_proposal_facts auf. Setze focus auf quantity für die Bestellmenge,
                delivery für Termine oder suppliers für Lieferanten. Gib keine freie Antwort aus.
                """),
            Map.of("role", "user", "content", "Erkläre die Bestellmenge und die verfügbaren Lieferantenangebote.")
        );
        try {
            var assistant = chat(messages);
            if (!validInvocation(assistant)) return factsOnly(facts);
            String focus = assistant.path("tool_calls").path(0).path("function").path("arguments")
                .path("focus").asText("quantity");
            return new Result("model", model, TOOL, render(facts, focus), facts);
        } catch (RestClientException ex) {
            return factsOnly(facts);
        }
    }

    private static String render(Facts facts, String focus) {
        var position = facts.inventoryPosition();
        String quantity = "Bestellvorschlag: " + facts.quantity() + " Stück.";
        if (position != null) {
            quantity += " Die Rechnung berücksichtigt " + position.path("reserved").asInt()
                + " reservierte Stück, " + position.path("safetyStock").asInt() + " Stück Sicherheitsbestand und "
                + position.path("inbound").asLong() + " Stück erwarteten Zugang im Horizont.";
        }
        String delivery = "Der Vorschlag plant mit " + facts.leadDays() + " Tagen Lieferzeit.";
        var best = facts.offers().stream().filter(Offer::withinHorizon).findFirst();
        String suppliers = best.map(offer -> offer.supplier() + " hat das günstigste rechtzeitige Angebot mit "
                + NumberFormat.getCurrencyInstance(Locale.GERMANY).format(offer.netTotal()) + " netto.")
            .orElse(facts.quantity() == 0 ? "" : "Kein rechtzeitiges Vergleichsangebot hinterlegt.");
        return switch (focus) {
            case "delivery" -> String.join(" ", delivery, quantity, suppliers).strip();
            case "suppliers" -> String.join(" ", suppliers, quantity, delivery).strip();
            default -> String.join(" ", quantity, delivery, suppliers).strip();
        };
    }

    static boolean validInvocation(JsonNode assistant) {
        var calls = assistant.path("tool_calls");
        if (!calls.isArray() || calls.isEmpty() || calls.size() > FOCUS.size()) return false;
        for (var call : calls) {
            var function = call.path("function");
            var arguments = function.path("arguments");
            if (!TOOL.equals(function.path("name").asText()) || !arguments.isObject()
                || (!arguments.isEmpty() && (arguments.size() != 1
                    || !FOCUS.contains(arguments.path("focus").asText())))) {
                return false;
            }
        }
        return true;
    }

    private Result factsOnly(Facts facts) {
        return new Result("facts", null, null, render(facts, "quantity"), facts);
    }

    private JsonNode chat(List<Map<String, String>> messages) {
        var reply = ollama.post().uri("/api/chat").body(Map.of(
            "model", model, "messages", messages, "stream", false, "tools", TOOLS,
            "options", Map.of("temperature", 0, "num_predict", 150)
        )).retrieve().body(JsonNode.class);
        return reply == null ? com.fasterxml.jackson.databind.node.MissingNode.getInstance() : reply.path("message");
    }
}
