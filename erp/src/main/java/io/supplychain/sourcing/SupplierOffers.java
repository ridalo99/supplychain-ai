package io.supplychain.sourcing;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

@Service
public class SupplierOffers {
    private final JdbcClient db;

    public SupplierOffers(JdbcClient db) {
        this.db = db;
    }

    public record Comparison(String currency, String plannedSupplier, List<Offer> offers) {}

    public record Offer(String supplier, BigDecimal unitPrice, int minimumQuantity,
                        int orderQuantity, int leadDays, LocalDate expectedOn,
                        boolean withinHorizon, BigDecimal netTotal) {}

    public Comparison compare(String sku, String plannedSupplier, int requiredQuantity,
                              int horizon, LocalDate cutoff) {
        if (requiredQuantity == 0) {
            return new Comparison("EUR", plannedSupplier, List.of());
        }
        var offers = db.sql("""
            with offers as (
                select supplier, unit_price_eur, minimum_quantity, lead_days,
                       greatest(minimum_quantity, ?) as order_quantity
                from supplier_offer where sku = ?
            )
            select supplier, unit_price_eur, minimum_quantity, lead_days, order_quantity,
                   lead_days <= ? as within_horizon, unit_price_eur * order_quantity as net_total
            from offers
            order by within_horizon desc, net_total, lead_days, supplier
            """)
            .params(requiredQuantity, sku, horizon)
            .query((row, index) -> {
                int lead = row.getInt("lead_days");
                return new Offer(row.getString("supplier"), row.getBigDecimal("unit_price_eur"),
                    row.getInt("minimum_quantity"), row.getInt("order_quantity"), lead,
                    cutoff.plusDays(lead), row.getBoolean("within_horizon"), row.getBigDecimal("net_total"));
            }).list();
        return new Comparison("EUR", plannedSupplier, offers);
    }
}
