package io.supplychain.sourcing;

import io.supplychain.sourcing.SupplierOffers.Comparison;
import io.supplychain.sourcing.SupplierOffers.Offer;
import java.math.BigDecimal;
import java.time.LocalDate;

public final class DeliveryScenario {
    private DeliveryScenario() {}

    public record Alternative(String supplier, LocalDate expectedOn, int orderQuantity, BigDecimal netTotal, String currency) {}
    public record Result(LocalDate cutoff, LocalDate horizonEnd, LocalDate plannedArrival, LocalDate simulatedArrival,
                         int delayDays, int plannedShortage, int simulatedShortage, Alternative alternative) {}

    public static Result compare(LocalDate cutoff, LocalDate horizonEnd, int leadDays, int quantity, int delayDays,
                          Comparison offers) {
        LocalDate plannedArrival = cutoff.plusDays(leadDays);
        LocalDate simulatedArrival = plannedArrival.plusDays(delayDays);
        int plannedShortage = plannedArrival.isAfter(horizonEnd) ? quantity : 0;
        int simulatedShortage = simulatedArrival.isAfter(horizonEnd) ? quantity : 0;
        var alternative = simulatedShortage > 0
            ? offers.offers().stream()
                .filter(offer -> qualifies(offer, horizonEnd, quantity, offers.plannedSupplier()))
                .findFirst()
                .map(offer -> new Alternative(offer.supplier(), offer.expectedOn(), offer.orderQuantity(),
                    offer.netTotal(), offers.currency())).orElse(null)
            : null;
        return new Result(cutoff, horizonEnd, plannedArrival, simulatedArrival, delayDays,
            plannedShortage, simulatedShortage, alternative);
    }

    private static boolean qualifies(Offer offer, LocalDate horizonEnd, int quantity, String plannedSupplier) {
        return !offer.supplier().equals(plannedSupplier) && !offer.expectedOn().isAfter(horizonEnd)
            && offer.orderQuantity() >= quantity;
    }
}
