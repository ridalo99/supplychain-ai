package io.supplychain.inventory;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class Inventory {
    private static final int CATALOG_SIZE = 25;
    private static final int MOVEMENT_SIZE = 50;
    private static final String STOCK = """
        select p.sku, p.name, p.on_hand as on_hand, coalesce(policy.reserved_stock, 0) as reserved,
               coalesce((select sum(i.ordered_quantity - i.received_quantity)
                         from inbound_order i where i.sku = p.sku and i.received_quantity < i.ordered_quantity), 0) as open
        from product p left join procurement_policy policy on policy.sku = p.sku
        """;
    private static final String CATALOG = "with stock as (" + STOCK + """
        )
        select * from stock
        where (:term = '' or strpos(lower(sku), :term) > 0 or strpos(lower(name), :term) > 0)
          and (not :openOnly or open > 0)
        """;

    private final JdbcClient db;

    Inventory(JdbcClient db) {
        this.db = db;
    }

    record Article(String sku, String name, int onHand, int reserved, long open) {}
    record Catalog(List<Article> items, long total, long page, long pages) {}
    record Expected(String reference, UUID proposalId, String status, LocalDate expectedOn, int ordered, int received,
                    int remaining, String externalReference) {}
    record Movement(UUID id, UUID proposalId, int quantity, String actor, OffsetDateTime bookedAt,
                    String deliveryNote, UUID receiptId, String reason) {}
    record Detail(Article article, List<Expected> inbound, List<Movement> movements, long movementTotal) {}

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Catalog catalog(String search, boolean openOnly, int requestedPage) {
        var parameters = Map.of("term", search.strip().toLowerCase(Locale.ROOT), "openOnly", openOnly);
        long total = db.sql("select count(*) from (" + CATALOG + ") eligible").params(parameters).query(Long.class).single();
        long pages = Math.max(1, (total + CATALOG_SIZE - 1) / CATALOG_SIZE);
        long page = Math.min(requestedPage, pages);
        var items = db.sql(CATALOG + " order by sku limit :limit offset :offset").params(parameters)
            .param("limit", CATALOG_SIZE).param("offset", (page - 1) * CATALOG_SIZE).query(Article.class).list();
        return new Catalog(items, total, page, pages);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Detail detail(String sku) {
        var article = db.sql(STOCK + " where p.sku = ?").param(sku).query(Article.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Artikel wurde nicht gefunden."));
        var inbound = db.sql("""
            select i.reference, i.source_proposal as proposal_id, p.status, i.expected_on,
                   i.ordered_quantity as ordered, i.received_quantity as received,
                   i.ordered_quantity - i.received_quantity as remaining, p.external_reference
            from inbound_order i left join proposal p on p.id = i.source_proposal
            where i.sku = ? and i.received_quantity < i.ordered_quantity
            order by i.expected_on, i.reference
            """).param(sku).query(Expected.class).list();
        var movementsFrom = " from goods_receipt_movement r join proposal p on p.id = r.proposal_id where p.sku = ? ";
        long movementTotal = db.sql("select count(*)" + movementsFrom).param(sku).query(Long.class).single();
        var movements = db.sql("select r.id, r.proposal_id, r.quantity, r.actor, r.booked_at, r.delivery_note, r.receipt_id, r.reason"
            + movementsFrom + "order by r.booked_at desc, r.proposal_id, r.id limit ?")
            .params(sku, MOVEMENT_SIZE).query(Movement.class).list();
        return new Detail(article, inbound, movements, movementTotal);
    }
}
