package io.supplychain.delivery;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.supplychain.HttpClients;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

@Service
class Delivery {
    private final JdbcClient db;
    private final RestClient partner;
    private final ObjectMapper json;

    Delivery(JdbcClient db, RestClient.Builder builder, ObjectMapper json,
             @Value("${supplychain.partner-url}") String url) {
        this.db = db;
        this.json = json;
        this.partner = HttpClients.internal(builder, url, Duration.ofSeconds(10));
    }

    record Order(UUID id, String sku, String supplier, int quantity) {}
    record Pending(Order order, int attempts) {}
    record Receipt(String reference) {}

    @Scheduled(fixedDelay = 1000)
    @Transactional
    public void dispatch() {
        var pending = db.sql("""
            select p.id, p.sku, p.supplier, p.quantity, o.attempts
            from outbox o join proposal p on p.id = o.proposal_id
            where not o.completed and o.due_at <= now()
            order by o.due_at, p.id limit 1 for update of o skip locked
            """).query((r, i) -> new Pending(new Order(r.getObject(1, UUID.class),
                r.getString(2), r.getString(3), r.getInt(4)), r.getInt(5))).optional();
        pending.ifPresent(this::send);
    }

    private void send(Pending pending) {
        var order = pending.order();
        Receipt receipt;
        try {
            byte[] payload = json.valueToTree(order).toString().getBytes(StandardCharsets.UTF_8);
            receipt = partner.put().uri("/orders/{id}", order.id())
                .contentType(MediaType.APPLICATION_JSON).contentLength(payload.length)
                .body(payload).retrieve().body(Receipt.class);
            if (receipt == null || receipt.reference() == null || receipt.reference().isBlank()) {
                recordFailure(pending, "Missing ERP reference", true);
                return;
            }
        } catch (RestClientResponseException e) {
            int code = e.getStatusCode().value();
            recordFailure(pending, "Partner HTTP " + code,
                code >= 500 || code == 408 || code == 429);
            return;
        } catch (RestClientException e) {
            recordFailure(pending, "Partner transport or response error", true);
            return;
        }
        db.sql("update proposal set status = 'SENT', external_reference = ? where id = ?")
            .params(receipt.reference(), order.id()).update();
        db.sql("update outbox set completed = true, attempts = attempts + 1, last_error = null where proposal_id = ?")
            .param(order.id()).update();
        audit(order.id(), "SENT");
    }

    private void recordFailure(Pending pending, String reason, boolean retryable) {
        var id = pending.order().id();
        int attempt = pending.attempts() + 1;
        boolean terminal = !retryable || attempt >= 5;
        db.sql("""
            update outbox set attempts = ?, completed = ?, last_error = ?,
            due_at = now() + (? * interval '1 second') where proposal_id = ?
            """).params(attempt, terminal, reason, 1 << attempt, id).update();
        if (terminal) {
            db.sql("update proposal set status = 'FAILED' where id = ?").param(id).update();
        }
        audit(id, (terminal ? "FAILED: " : "RETRY: ") + reason);
    }

    private void audit(UUID id, String action) {
        db.sql("insert into audit(proposal_id, action, actor) values (?, ?, 'erp-dispatcher')")
            .params(id, action).update();
    }
}
