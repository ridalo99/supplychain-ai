package io.supplychain.assistance;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.supplychain.sourcing.SupplierOffers.Offer;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.web.client.RestClient;
import static org.junit.jupiter.api.Assertions.*;

class ProcurementReviewTest {
    private final ObjectMapper json = new ObjectMapper();
    private Offer offer(String name, int days, int quantity, int total) {
        return new Offer(name, BigDecimal.valueOf(total / quantity), quantity, quantity, days,
            LocalDate.of(2027, 1, 1).plusDays(days), days <= 5, BigDecimal.valueOf(total));
    }

    private ProposalExplanation.Facts sample() {
        return new ProposalExplanation.Facts("demo", 303, 45, 5, "Nord", null, 348, "2027-01-01",
            List.of(offer("Spät", 8, 303, 303), offer("Nord", 5, 303, 909), offer("West", 3, 320, 640)));
    }

    @Test
    void excludesLateOffersAndSeparatesEvidence() throws Exception {
        var data = ProcurementReview.collect(sample(), json.readTree("""
            {"evaluation":{"selected":{"mae":2.5},"baseline":{"mae":3}}}
            """));
        assertTrue(data.surplus());
        assertNull(ProcurementReview.checked(true, "Beide Angebote decken den Bedarf exakt."));
        assertNull(ProcurementReview.checked(true, "Es entsteht kein Überbestand."));
        assertTrue(data.planning().contains("2,50"));
        assertFalse(data.planning().contains("West"));
        assertFalse(data.sourcing().contains("Spät"));
        assertTrue(data.sourcing().contains("269,00 EUR"));
        assertTrue(data.sourcing().contains("17 über Bedarf"));
        assertTrue(data.sourcing().indexOf("640,00") < data.sourcing().indexOf("909,00"));
        var result = ProcurementReview.run("Vergleich", data, (role, question, context, evidence) -> {
            if (context.equals(data.planning())) return "Planung geprüft";
            if (context.equals(data.sourcing())) return null;
            assertTrue(context.contains("Planung geprüft"));
            assertFalse(evidence.contains("Planung geprüft"));
            return "West verursacht Überbestand.";
        });
        assertEquals("West verursacht Überbestand.", result.analysis());
        assertNull(result.findings().getLast().analysis());
    }

    @Test
    void noModelKeepsBothFacts() {
        var assistant = new ProposalAssistant(RestClient.builder(), "", "http://localhost");
        var result = assistant.review("Vergleich", sample(), json.createObjectNode());
        assertNull(result.analysis());
        assertEquals(2, result.findings().size());
        assertTrue(result.message().contains("Keine Testwerte"));
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "SC_TEST_MODEL", matches = ".+")
    void localReview() {
        var assistant = new ProposalAssistant(RestClient.builder(), System.getenv("SC_TEST_MODEL"), "http://127.0.0.1:11439");
        var result = assistant.review("Wie passen Bestellbedarf und Lieferantenangebote zusammen?", sample(), json.createObjectNode());
        System.out.println("Review: " + result);
        assertNotNull(result.analysis());
        assertTrue(result.analysis().toLowerCase().contains("überbestand"));
    }
}
