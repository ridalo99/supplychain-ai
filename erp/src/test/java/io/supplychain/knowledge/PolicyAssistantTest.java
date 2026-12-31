package io.supplychain.knowledge;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PolicyAssistantTest {
    private final ObjectMapper json = new ObjectMapper();

    @Test
    void acceptsOnlyAnIndexForAnAlreadyRetrievedSource() throws Exception {
        assertEquals(2, selection("select_policy_source", "{\"number\":2}"));
        assertEquals(0, selection("select_policy_source", "{\"number\":3}"));
        assertEquals(0, selection("select_policy_source", "{\"number\":\"1\"}"));
        assertEquals(0, selection("select_policy_source", "{\"number\":1,\"id\":\"restricted\"}"));
        assertEquals(0, selection("get_other_document", "{\"number\":1}"));
    }

    private int selection(String tool, String arguments) throws Exception {
        return PolicyAssistant.validatedSelection(json.readTree("""
            {"message":{"tool_calls":[{"function":{"name":"%s","arguments":%s}}]}}
            """.formatted(tool, arguments)), 2);
    }
}
