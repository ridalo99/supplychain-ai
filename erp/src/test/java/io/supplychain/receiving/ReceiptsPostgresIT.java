package io.supplychain.receiving;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.server.ResponseStatusException;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Testcontainers
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@SpringBootTest(properties = {
    "PLANNER_PASSWORD=planner-test", "APPROVER_PASSWORD=approver-test",
    "WAREHOUSE_PASSWORD=warehouse-test", "AUDITOR_PASSWORD=auditor-test", "ERP_OLLAMA_MODEL="
})
class ReceiptsPostgresIT {
    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17-alpine");

    private static final String ACTOR = "warehouse-it";
    private static final int ORDERED = 100;
    private static final int OPENING = 45;
    private static final String FORCED_FAILURE = "receipt rollback fixture";

    @Autowired Receipts receipts;
    @Autowired JdbcClient db;
    private UUID orderId;

    @BeforeEach
    void seedConfirmedOrder() {
        orderId = UUID.randomUUID();
        String sku = "TEST-" + orderId;
        db.sql("insert into product (sku, name, supplier, on_hand, lead_days) values (?, ?, 'Test', ?, 7)")
            .params(sku, sku, OPENING).update();
        db.sql("insert into sales_import (id, sku, series) values (?, ?, '[]'::jsonb)").params(orderId, sku).update();
        db.sql("""
            insert into proposal (id, sku, supplier, on_hand, lead_days, quantity, forecast, status, external_reference)
            values (?, ?, 'Test', ?, 7, ?, '{}'::jsonb, 'SENT', ?)
            """).params(orderId, sku, OPENING, ORDERED, "ERP-" + orderId).update();
        db.sql("""
            insert into inbound_order (reference, sku, source_proposal, expected_on, ordered_quantity)
            values (?, ?, ?, current_date, ?)
            """).params(orderId.toString(), sku, orderId, ORDERED).update();
    }

    @Test
    void parallelReceiptsCannotOverbookTheOrder() throws Exception {
        var statuses = race(
            () -> book(UUID.randomUUID(), 70, "LS-A"),
            () -> book(UUID.randomUUID(), 70, "LS-B"));

        assertThat(statuses).containsExactlyInAnyOrder(HttpStatus.OK, HttpStatus.CONFLICT);
        assertState(70, 1, 0, "GOODS_RECEIVED");
    }

    @Test
    void parallelReplayOfSameReceiptCommitsOnce() throws Exception {
        UUID receiptId = UUID.randomUUID();
        var statuses = race(
            () -> book(receiptId, 30, "LS-REPLAY"),
            () -> book(receiptId, 30, "LS-REPLAY"));

        assertThat(statuses).containsExactly(HttpStatus.OK, HttpStatus.OK);
        assertState(30, 1, 0, "GOODS_RECEIVED");
    }

    @Test
    void parallelCorrectionsCannotReverseMoreThanOriginalReceipt() throws Exception {
        UUID receiptId = UUID.randomUUID();
        book(receiptId, 30, "LS-KORREKTUR");
        var statuses = race(
            () -> correct(receiptId, UUID.randomUUID(), 20),
            () -> correct(receiptId, UUID.randomUUID(), 20));

        assertThat(statuses).containsExactlyInAnyOrder(HttpStatus.OK, HttpStatus.CONFLICT);
        assertState(10, 1, 1, "GOODS_RECEIVED", "GOODS_RECEIPT_CORRECTED");
        assertThat(receipts.bookings(orderId).getFirst().correctable()).isEqualTo(10);
    }

    @Test
    void auditFailureRollsBackStockBalanceInboundAndReceipt() {
        UUID receiptId = UUID.randomUUID();
        failAuditWrite("GOODS_RECEIVED", () -> book(receiptId, 30, "LS-ROLLBACK"));

        assertState(0, 0, 0);
        book(receiptId, 30, "LS-ROLLBACK");
        assertState(30, 1, 0, "GOODS_RECEIVED");
    }

    @Test
    void auditFailureRollsBackStockBalanceInboundAndCorrection() {
        UUID receiptId = UUID.randomUUID();
        UUID correctionId = UUID.randomUUID();
        book(receiptId, 30, "LS-REVERSAL-ROLLBACK");
        failAuditWrite("GOODS_RECEIPT_CORRECTED", () -> correct(receiptId, correctionId, 20));

        assertState(30, 1, 0, "GOODS_RECEIVED");
        assertThat(receipts.bookings(orderId).getFirst().correctable()).isEqualTo(30);
        correct(receiptId, correctionId, 20);
        assertState(10, 1, 1, "GOODS_RECEIVED", "GOODS_RECEIPT_CORRECTED");
    }

    private void book(UUID receiptId, int quantity, String note) {
        receipts.book(orderId, receiptId, quantity, note, ACTOR);
    }

    private void correct(UUID receiptId, UUID correctionId, int quantity) {
        receipts.correct(orderId, receiptId, correctionId, quantity, "Zählung abgeglichen", ACTOR);
    }

    private List<HttpStatus> race(Runnable first, Runnable second) throws Exception {
        var barrier = new CyclicBarrier(2);
        // Each worker enters the Spring proxy on a separate thread and uses its own transaction.
        var pool = Executors.newFixedThreadPool(2);
        try {
            var a = pool.submit(racer(barrier, first));
            var b = pool.submit(racer(barrier, second));
            return List.of(a.get(15, TimeUnit.SECONDS), b.get(15, TimeUnit.SECONDS));
        } finally {
            pool.shutdownNow();
        }
    }

    private Callable<HttpStatus> racer(CyclicBarrier barrier, Runnable action) {
        return () -> {
            barrier.await(10, TimeUnit.SECONDS);
            try {
                action.run();
                return HttpStatus.OK;
            } catch (ResponseStatusException exception) {
                if (exception.getStatusCode() == HttpStatus.CONFLICT) return HttpStatus.CONFLICT;
                throw exception;
            }
        };
    }

    private void assertState(int received, long bookings, long corrections, String... auditActions) {
        assertThat(receipts.read(orderId)).isEqualTo(
            new Receipts.Summary(ORDERED, received, ORDERED - received, OPENING + received));
        assertThat(db.sql("select count(*) from goods_receipt where proposal_id = ?")
            .param(orderId).query(Long.class).single()).isEqualTo(bookings);
        assertThat(db.sql("select count(*) from goods_receipt_reversal where proposal_id = ?")
            .param(orderId).query(Long.class).single()).isEqualTo(corrections);
        assertThat(db.sql("select action from audit where proposal_id = ? order by id")
            .param(orderId).query(String.class).list()).containsExactly(auditActions);
    }

    private void failAuditWrite(String action, Runnable operation) {
        // Restrict the fault to this fixture. The audit insert occurs after the stock, inbound and ledger writes.
        db.sql("""
            create function reject_receipt_test_audit() returns trigger language plpgsql as $$
            begin
                if new.proposal_id = '%s'::uuid and new.action = '%s' then
                    raise exception '%s' using errcode = '23514';
                end if;
                return new;
            end;
            $$
            """.formatted(orderId, action, FORCED_FAILURE)).update();
        try {
            db.sql("""
                create trigger receipt_test_fault before insert on audit
                for each row execute function reject_receipt_test_audit()
                """).update();
            assertThatThrownBy(operation::run).isInstanceOfSatisfying(DataAccessException.class, error ->
                assertThat(error.getMostSpecificCause()).hasMessageContaining(FORCED_FAILURE));
        } finally {
            db.sql("drop trigger if exists receipt_test_fault on audit").update();
            db.sql("drop function reject_receipt_test_audit()").update();
        }
    }
}
