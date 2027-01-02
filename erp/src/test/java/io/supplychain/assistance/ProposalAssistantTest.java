package io.supplychain.assistance;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProposalAssistantTest {
    @Test
    void supplierSearchHandlesMissingLettersAndKeepsPolicyQuestionsSeparate() {
        assertTrue(ProposalAssistant.supplierSearch("wo finde ich am besten eferanten"));
        assertTrue(ProposalAssistant.supplierSearch("Wie kann ich Lieferanten anlegen?"));
        assertFalse(ProposalAssistant.supplierSearch("Wo finde ich die Richtlinie für Lieferanten?"));
        assertFalse(ProposalAssistant.supplierSearch("Welcher Lieferant ist am günstigsten?"));
    }

    private final ObjectMapper json = new ObjectMapper();

    @Test
    void acceptsOnlyOneReadOnlyToolWithoutArguments() throws Exception {
        assertEquals(ProposalAssistant.Tool.RECEIVING, ProposalAssistant.requestedTool(json.readTree("""
            {"tool_calls":[{"function":{"name":"get_receiving_summary","arguments":{}}}]}
            """)).orElseThrow());
        for (String message : new String[] {
                "{\"tool_calls\":[{\"function\":{\"name\":\"approve\",\"arguments\":{}}}]}",
                "{\"tool_calls\":[{\"function\":{\"name\":\"get_receiving_summary\",\"arguments\":{\"id\":\"other\"}}}]}",
                "{\"tool_calls\":[{},{}]}"
            }) {
            assertTrue(ProposalAssistant.requestedTool(json.readTree(message)).isEmpty());
        }
    }

    @Test
    void fallsBackToTheMatchingErpTopic() {
        assertEquals(ProposalAssistant.Tool.RECEIVING, ProposalAssistant.fallback("Wie viel ist noch offen?"));
        assertEquals(ProposalAssistant.Tool.POLICY, ProposalAssistant.fallback("Welche Regel gilt bei Lieferverzug?"));
        assertEquals(ProposalAssistant.Tool.DELAY, ProposalAssistant.fallback("Was wäre, wenn der Lieferant später liefert?"));
        assertEquals(ProposalAssistant.Tool.FACTS, ProposalAssistant.fallback("Welcher Lieferant ist vorgesehen?"));
    }

    @Test
    void acceptsOnlyTheUserConfirmedDaysInAScenarioCall() throws Exception {
        String call = """
            {"tool_calls":[{"function":{"name":"simulate_delivery_delay","arguments":%s}}]}
            """;
        assertTrue(ProposalAssistant.validDelayInvocation(json.readTree(call.formatted("{\"delay_days\":3}")), 3));
        assertFalse(ProposalAssistant.validDelayInvocation(json.readTree(call.formatted("{\"delay_days\":2}")), 3));
        assertFalse(ProposalAssistant.validDelayInvocation(json.readTree(call.formatted("{\"delay_days\":3,\"id\":\"other\"}")), 3));
    }
}
