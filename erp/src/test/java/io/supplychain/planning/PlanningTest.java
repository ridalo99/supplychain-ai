package io.supplychain.planning;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class PlanningTest {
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
