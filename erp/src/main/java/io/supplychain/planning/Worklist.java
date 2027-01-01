package io.supplychain.planning;

import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
class Worklist {
    private static final int PAGE_SIZE = 25;
    private static final String FROM = """
        from proposal p join sales_import i on i.id = p.id
        left join inbound_order inbound on inbound.source_proposal = p.id
        """;
    private static final String OPEN_RECEIPT = """
        p.status = 'SENT' and inbound.received_quantity < inbound.ordered_quantity
        """;
    private static final String MATCH = """
        where (:term = '' or strpos(lower(p.sku), :term) > 0
            or strpos(lower(p.supplier), :term) > 0 or strpos(p.id::text, :term) > 0
            or strpos(lower(coalesce(p.external_reference, '')), :term) > 0)
          and (:status = '' or p.status = :status)
          and case :queue
            when 'APPROVAL' then p.status = 'PROPOSED' and p.quantity > 0
            when 'DELIVERY' then p.status in ('APPROVED','FAILED','SENT')
            when 'RECEIVING' then %s
            else true
          end
        """.formatted(OPEN_RECEIPT);

    private final JdbcClient db;

    Worklist(JdbcClient db) {
        this.db = db;
    }

    enum Queue { ALL, APPROVAL, DELIVERY, RECEIVING }
    enum Status { PROPOSED, APPROVED, SENT, FAILED, REJECTED }
    record Counts(long all, long approval, long delivery, long receiving) {}
    record Entry(UUID id, String sku, String supplier, String status, int quantity, String externalReference,
                 Integer remaining, LocalDate expectedOn) {}
    record Result(List<Entry> items, Counts counts, long total, long page, long pages) {}

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Result find(Queue queue, Status status, String search, int requestedPage) {
        var counts = db.sql("""
            select count(*) as total, count(*) filter (where p.status = 'PROPOSED' and p.quantity > 0) as approval,
                   count(*) filter (where p.status in ('APPROVED','FAILED','SENT')) as delivery,
                   count(*) filter (where %s) as receiving
            """.formatted(OPEN_RECEIPT) + FROM)
            .query((row, index) -> new Counts(row.getLong(1), row.getLong(2), row.getLong(3), row.getLong(4))).single();
        var parameters = java.util.Map.of("term", search.strip().toLowerCase(Locale.ROOT),
            "status", queue == Queue.ALL && status != null ? status.name() : "", "queue", queue.name());
        long total = db.sql("select count(*) " + FROM + MATCH).params(parameters).query(Long.class).single();
        long pages = Math.max(1, (total + PAGE_SIZE - 1) / PAGE_SIZE);
        long page = Math.min(requestedPage, pages);
        var items = db.sql("""
            select p.id, p.sku, p.supplier, p.status, p.quantity, p.external_reference,
                   inbound.ordered_quantity - inbound.received_quantity as remaining, inbound.expected_on
            """ + FROM + MATCH + """
            order by case when :queue = 'DELIVERY' then
                case p.status when 'FAILED' then 0 when 'APPROVED' then 1 else 2 end end,
                case when :queue = 'RECEIVING' then inbound.expected_on end, i.created_at desc, p.id
            limit :limit offset :offset
            """).params(parameters).param("limit", PAGE_SIZE).param("offset", (page - 1) * PAGE_SIZE)
            .query((row, index) -> new Entry(row.getObject(1, UUID.class), row.getString(2), row.getString(3),
                row.getString(4), row.getInt(5), row.getString(6), row.getObject(7, Integer.class),
                row.getObject(8, LocalDate.class))).list();
        return new Result(items, counts, total, page, pages);
    }
}
