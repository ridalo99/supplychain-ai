package io.supplychain.assistance;

import com.fasterxml.jackson.databind.JsonNode;
import io.supplychain.HttpClients;
import io.supplychain.knowledge.PolicyKnowledge.Source;
import io.supplychain.sourcing.DeliveryScenario;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Service
public class ProposalAssistant {
    public enum Tool {
        RECEIVING("get_receiving_summary", "Actual goods receipts, remaining units, current inventory."),
        DELAY("simulate_delivery_delay", "What-if analysis of a hypothetical supplier delivery delay before approval."),
        FACTS("get_proposal_facts", "Procurement proposal, planned quantity, delivery lead time or supplier offers."),
        POLICY("search_policies", "Company purchasing or inventory policy, approval rules and source citations.");

        final String name;
        final String description;

        Tool(String name, String description) {
            this.name = name;
            this.description = description;
        }
    }

    private static final List<?> TOOLS = Arrays.stream(Tool.values()).map(tool -> Map.of(
        "type", "function", "function", Map.of(
            "name", tool.name, "description", tool.description,
            "parameters", Map.of("type", "object", "additionalProperties", false, "properties", Map.of())
        )
    )).toList();

    public record Selection(Tool tool, String mode) {}
    public record Reply(String tool, String mode, String message, String destination, Source source,
                        DeliveryScenario.Result scenario) {}

    private final String model;
    private final RestClient ollama;

    ProposalAssistant(RestClient.Builder builder, @Value("${ERP_OLLAMA_MODEL:}") String model,
                      @Value("${ERP_OLLAMA_URL:http://127.0.0.1:11434}") String url) {
        this.model = model;
        this.ollama = HttpClients.internal(builder, url, Duration.ofSeconds(15));
    }

    public Selection select(String question) {
        if (!model.isBlank()) {
            try {
                var response = askModel(TOOLS, """
                            Wähle genau ein lesendes Werkzeug für die Frage zum geöffneten ERP-Vorgang.
                            Fragen zum tatsächlichen Wareneingang oder zur offenen Restmenge gehören zu get_receiving_summary.
                            Was-wäre-wenn-Fragen zur Auswirkung einer Lieferverzögerung gehören zu simulate_delivery_delay.
                            Fragen nach Regeln und Richtlinien gehören zu search_policies.
                            Andere Fragen zu Menge, Lieferzeit und Anbietern gehören zu get_proposal_facts.
                            Verwende genau ein Werkzeug ohne Argumente. Formuliere keine Antwort.
                            """, question);
                if (response != null) {
                    var tool = requestedTool(response.path("message"));
                    if (tool.isPresent()) return new Selection(tool.get(), "model");
                }
            } catch (RestClientException ex) {
                // With a model outage, known topics use the same ERP services directly.
            }
        }
        return new Selection(fallback(question), "facts");
    }

    static Optional<Tool> requestedTool(JsonNode message) {
        var calls = message.path("tool_calls");
        if (!calls.isArray() || calls.size() != 1) return Optional.empty();
        var function = calls.get(0).path("function");
        var arguments = function.path("arguments");
        if (!arguments.isObject() || !arguments.isEmpty()) return Optional.empty();
        return Arrays.stream(Tool.values()).filter(tool -> tool.name.equals(function.path("name").asText())).findFirst();
    }

    static Tool fallback(String question) {
        String text = question.toLowerCase(Locale.GERMAN);
        if (text.contains("richtlinie") || text.contains("regel") || text.contains("vorschrift")
            || text.contains("sonderkondition") || text.contains("wer darf")) return Tool.POLICY;
        if (text.contains("lieferverzug") || text.contains("lieferverzögerung") || text.contains("später ankommt")
            || text.contains("später liefert")) return Tool.DELAY;
        if (text.contains("wareneingang") || text.contains("restmenge") || text.contains("noch offen")
            || text.contains("eingegangen") || text.contains("bereits geliefert")) return Tool.RECEIVING;
        return Tool.FACTS;
    }

    public Reply reply(Selection selection, String message, String destination, Source source) {
        return reply(selection, message, destination, source, null);
    }

    public Reply reply(Selection selection, String message, String destination, Source source, DeliveryScenario.Result scenario) {
        return new Reply(selection.tool().name, selection.mode(), message, destination, source, scenario);
    }

    public Selection selectDelay(int days) {
        if (!model.isBlank()) {
            var tools = List.of(Map.of("type", "function", "function", Map.of(
                "name", Tool.DELAY.name, "description", Tool.DELAY.description,
                "parameters", Map.of("type", "object", "additionalProperties", false,
                    "required", List.of("delay_days"),
                    "properties", Map.of("delay_days", Map.of("type", "integer", "enum", List.of(days))))
            )));
            try {
                var response = askModel(tools, """
                    Rufe simulate_delivery_delay mit genau dem Parameter delay_days auf.
                    Der Vorgang steht im ERP fest. Sende keinen Identifikator.
                    """, "Simuliere den Lieferverzug mit den bestätigten Parametern {\"delay_days\": " + days + "}.");
                if (response != null && validDelayInvocation(response.path("message"), days)) {
                    return new Selection(Tool.DELAY, "model");
                }
            } catch (RestClientException ex) {
                // The user-specified scenario is still available through the ERP calculation.
            }
        }
        return new Selection(Tool.DELAY, "facts");
    }

    static boolean validDelayInvocation(JsonNode message, int days) {
        var calls = message.path("tool_calls");
        if (!calls.isArray() || calls.size() != 1) return false;
        var function = calls.get(0).path("function");
        var arguments = function.path("arguments");
        var delay = arguments.path("delay_days");
        return Tool.DELAY.name.equals(function.path("name").asText())
            && arguments.isObject() && arguments.size() == 1
            && delay.isIntegralNumber() && delay.canConvertToInt() && delay.intValue() == days;
    }

    private JsonNode askModel(List<?> tools, String instruction, String question) {
        return ollama.post().uri("/api/chat").body(Map.of(
            "model", model, "tools", tools, "stream", false,
            "options", Map.of("temperature", 0, "num_predict", 150),
            "messages", List.of(Map.of("role", "system", "content", instruction),
                Map.of("role", "user", "content", question))
        )).retrieve().body(JsonNode.class);
    }
}
