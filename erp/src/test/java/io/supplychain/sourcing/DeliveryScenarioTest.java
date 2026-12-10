package io.supplychain.sourcing;

import io.supplychain.sourcing.SupplierOffers.Comparison;
import io.supplychain.sourcing.SupplierOffers.Offer;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class DeliveryScenarioTest {
    private final LocalDate cutoff = LocalDate.of(2025, 11, 23);
    private final LocalDate horizon = cutoff.plusDays(7);

    @Test
    void includesAnArrivalOnTheLastDayAndExcludesTheNextDay() {
        var noOffers = new Comparison("EUR", "Planned", List.of());
        var onTime = DeliveryScenario.compare(cutoff, horizon, 7, 168, 0, noOffers);
        assertEquals(0, onTime.simulatedShortage());
        var late = DeliveryScenario.compare(cutoff, horizon, 7, 168, 1, noOffers);
        assertEquals(horizon.plusDays(1), late.simulatedArrival());
        assertEquals(0, late.plannedShortage());
        assertEquals(168, late.simulatedShortage());
        assertNull(late.alternative());
    }

    @Test
    void alternativeMustBeTimelySufficientAndDifferentFromTheDelayedSupplier() {
        var offers = new Comparison("EUR", "Planned", List.of(
            offer("Planned", 7, 168),
            offer("Late", 8, 168),
            offer("Insufficient", 3, 167),
            offer("Alternative", 6, 168)
        ));
        var result = DeliveryScenario.compare(cutoff, horizon, 7, 168, 3, offers);
        assertEquals("Alternative", result.alternative().supplier());
        assertEquals(cutoff.plusDays(6), result.alternative().expectedOn());
    }

    private Offer offer(String supplier, int lead, int quantity) {
        return new Offer(supplier, BigDecimal.TEN, 1, quantity, lead, cutoff.plusDays(lead),
            lead <= 7, BigDecimal.TEN.multiply(BigDecimal.valueOf(quantity)));
    }
}
