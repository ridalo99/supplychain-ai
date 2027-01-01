package io.supplychain.assistance;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.web.client.RestClient;

import static org.junit.jupiter.api.Assertions.*;

class AnalysisTest {
    private static final String QUESTION = "Warum soll ich so viel bestellen?";
    private static final String FACTS = "Bedarf: 348 Stück. Bestand: 45 Stück. Bestellvorschlag: 303 Stück.";

    private ProposalAssistant.Reply ask(ProposalAssistant assistant) {
        var selection = new ProposalAssistant.Selection(ProposalAssistant.Tool.FACTS, "facts");
        return assistant.analyze(QUESTION, assistant.reply(selection, FACTS, "forecast", null));
    }

    @Test
    void separatesAnalysisFromFactsAndRejectsUnsupportedAmounts() throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        var replies = new java.util.ArrayDeque<>(java.util.List.of("Es fehlen 303 Stück.", "Es fehlen 999 Stück.", ""));
        server.createContext("/api/chat", exchange -> {
            try (exchange) {
                String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                if (!body.contains(QUESTION) || !body.contains(FACTS) || body.contains("tools")) {
                    exchange.sendResponseHeaders(400, -1);
                    return;
                }
                byte[] data = ("""
                    {"done":true,"message":{"content":"%s"}}
                    """).formatted(replies.remove()).getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, data.length);
                exchange.getResponseBody().write(data);
            }
        });
        server.start();
        var assistant = new ProposalAssistant(RestClient.builder(), "test", "http://127.0.0.1:" + server.getAddress().getPort());
        try {
            var answer = ask(assistant);
            assertEquals(FACTS, answer.message());
            assertEquals("Es fehlen 303 Stück.", answer.analysis());
            assertNull(ask(assistant).analysis());
            assertNull(ask(assistant).analysis());
        } finally {
            server.stop(0);
        }
        assertEquals(FACTS, ask(assistant).message());
    }

    @Test
    void rejectsQuantityChangesEvenWhenAllNumbersExist() {
        assertFalse(ProposalAssistant.supported("Man sollte mehr als den Vorschlag von 303 Stück bestellen.", FACTS));
        assertFalse(ProposalAssistant.supported("Die Menge auf 45 Stück reduzieren.", FACTS));
        assertTrue(ProposalAssistant.supported("Der Vorschlag von 303 Stück deckt die Lücke.", FACTS));
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "SC_TEST_MODEL", matches = ".+")
    void localModel() {
        var assistant = new ProposalAssistant(RestClient.builder(), System.getenv("SC_TEST_MODEL"), "http://127.0.0.1:11439");
        var selection = assistant.select(QUESTION);
        assertEquals(ProposalAssistant.Tool.FACTS, selection.tool());
        var result = assistant.analyze(QUESTION, assistant.reply(selection, FACTS, "forecast", null));
        System.out.println(selection.mode() + " / " + result.analysis());
        assertNotNull(result.analysis());
    }
}
