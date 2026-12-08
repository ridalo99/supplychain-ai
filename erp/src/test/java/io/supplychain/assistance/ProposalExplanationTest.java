package io.supplychain.assistance;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProposalExplanationTest {
    private final ObjectMapper json = new ObjectMapper();

    @Test
    void acceptsOnlyTheReadToolWithAnOptionalAllowedFocus() throws Exception {
        assertTrue(ProposalExplanation.validInvocation(json.readTree("""
            {"tool_calls":[{"function":{"name":"get_proposal_facts","arguments":{}}}]}
            """)));
        assertTrue(ProposalExplanation.validInvocation(json.readTree("""
            {"tool_calls":[{"function":{"name":"get_proposal_facts","arguments":{"focus":"suppliers"}}}]}
            """)));
        assertFalse(ProposalExplanation.validInvocation(json.readTree("""
            {"tool_calls":[{"function":{"name":"approve","arguments":{}}}]}
            """)));
        assertFalse(ProposalExplanation.validInvocation(json.readTree("""
            {"tool_calls":[{"function":{"name":"get_proposal_facts","arguments":{"id":"another-proposal"}}}]}
            """)));
        assertTrue(ProposalExplanation.validInvocation(json.readTree("""
            {"tool_calls":[{"function":{"name":"get_proposal_facts","arguments":{"focus":"quantity"}}},
                           {"function":{"name":"get_proposal_facts","arguments":{"focus":"suppliers"}}}]}
            """)));
        assertFalse(ProposalExplanation.validInvocation(json.readTree("""
            {"tool_calls":[{"function":{"name":"get_proposal_facts","arguments":{}}},
                           {"function":{"name":"approve","arguments":{}}}]}
            """)));
        assertFalse(ProposalExplanation.validInvocation(json.readTree("""
            {"content":"unverified model text"}
            """)));
    }
}
