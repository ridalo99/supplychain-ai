package io.supplychain.assistance;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class NemotronTest {
    @Test
    void verifiesCompletionAndRejectsUnsupportedAmounts() {
        var builder = RestClient.builder().baseUrl("https://example.invalid");
        var mock = MockRestServiceServer.bindTo(builder).build();
        for (String answer : List.of("303 Stück", "900 Stück")) {
            mock.expect(requestTo("https://example.invalid/v1/chat/completions"))
                .andExpect(header("Authorization", "Bearer demo"))
                .andExpect(jsonPath("$.model").value("nvidia/nemotron-3.5-lightning-30b-a3b"))
                .andRespond(withSuccess("""
                    {"choices":[{"finish_reason":"stop","message":{"content":"%s"}}]}
                    """.formatted(answer), MediaType.APPLICATION_JSON));
        }
        var client = builder.build();
        assertEquals("303 Stück", ProposalAssistant.nemotron(client,"demo",List.of(),"303 Stück"));
        assertNull(ProposalAssistant.nemotron(client,"demo",List.of(),"303 Stück"));
        mock.verify();
    }
}
