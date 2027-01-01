package io.supplychain.planning;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class PlanningTest {
    @Test
    void followUpKeepsHistorySeparateFromTheCurrentQuestion() {
        var initial = new ProposalApi.AssistantQuestion(" Welches Angebot? ", null, true, null);
        assertEquals("Welches Angebot?", initial.contextualQuestion());
        var turn = new ProposalApi.Turn("Welches Angebot?", "West ist günstiger.");
        var next = new ProposalApi.AssistantQuestion("Warum?", null, true, java.util.List.of(turn));
        org.junit.jupiter.api.Assertions.assertTrue(next.contextualQuestion().contains("West ist günstiger."));
        org.junit.jupiter.api.Assertions.assertTrue(next.contextualQuestion().endsWith("Aktuelle Frage: Warum?"));
    }

    @Test
    void roundsRequiredUnitsUp() {
        assertEquals(6, Planning.shortage(10.01, 5));
    }

    @Test
    void sufficientStockNeedsNoOrder() {
        assertEquals(0, Planning.shortage(9.75, 10));
    }

    @Test
    void includesReservationsSafetyStockAndInbound() {
        var position = new Planning.InventoryPosition(25, 35, 100, LocalDate.of(2025, 11, 30));
        assertEquals(168, Planning.shortage(347.641058, 140, position));
    }
}
