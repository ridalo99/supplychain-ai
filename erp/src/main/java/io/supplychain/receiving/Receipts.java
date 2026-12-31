package io.supplychain.receiving;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class Receipts {
    private final JdbcClient db;

    Receipts(JdbcClient db) {
        this.db = db;
    }

    public record Summary(int ordered, int received, int remaining, int onHand) {}

    private record Position(String sku, String status, int ordered, int received, int onHand) {
        Summary summary() {
            return new Summary(ordered, received, ordered - received, onHand);
        }
    }

    private Position position(UUID orderId) {
        var position = db.sql("""
            select p.sku, p.status, i.ordered_quantity, i.received_quantity, s.on_hand
            from proposal p join product s on s.sku = p.sku
            left join inbound_order i on i.source_proposal = p.id
            where p.id = ?
            """).param(orderId)
            .query((row, index) -> new Position(row.getString(1), row.getString(2),
                row.getInt(3), row.getInt(4), row.getInt(5)))
            .optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Vorgang wurde nicht gefunden."));
        if (!position.status().equals("SENT") || position.ordered() == 0) {
            throw conflict("Wareneingänge sind nach bestätigter ERP-Zustellung verfügbar.");
        }
        return position;
    }

    public Summary read(UUID orderId) {
        return position(orderId).summary();
    }

    record Booking(UUID id, String deliveryNote, int quantity, int correctable, String actor, OffsetDateTime bookedAt) {}
    private record Correction(UUID receiptId, int quantity, String reason) {}

    private static final String BOOKINGS = """
        select g.id, g.delivery_note, g.quantity,
               g.quantity - coalesce(sum(r.quantity), 0)::integer as correctable, g.actor, g.booked_at
        from goods_receipt g
        left join goods_receipt_reversal r on (r.proposal_id, r.receipt_id) = (g.proposal_id, g.id)
        where g.proposal_id = ?
        """;
    private static final String GROUP_BOOKINGS = """
        group by g.proposal_id, g.id
        """;

    List<Booking> bookings(UUID orderId) {
        position(orderId);
        return db.sql(BOOKINGS + GROUP_BOOKINGS + " order by g.booked_at desc, g.id")
            .param(orderId).query(Booking.class).list();
    }

    private Position lockPosition(UUID orderId) {
        // Use the same proposal → product lock order as the approval flow.
        db.sql("select id from proposal where id = ? for update").param(orderId).query(UUID.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Vorgang wurde nicht gefunden."));
        return position(orderId);
    }

    @Transactional
    public Summary book(UUID orderId, UUID receiptId, int quantity, String deliveryNote, String actor) {
        var position = lockPosition(orderId);
        String note = deliveryNote == null ? null : deliveryNote.strip();
        var existing = db.sql(BOOKINGS + " and g.id = ? " + GROUP_BOOKINGS)
            .params(orderId, receiptId).query(Booking.class).optional();
        if (existing.isPresent()) {
            var original = existing.get();
            if (original.quantity() != quantity || !Objects.equals(original.deliveryNote(), note)) {
                throw conflict("Diese Buchungs-ID wurde bereits für einen anderen Wareneingang verwendet.");
            }
            return position.summary();
        }
        if (note == null || note.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Gib die Lieferscheinnummer ein.");
        }
        boolean duplicateNote = db.sql("select exists (select 1 from (" + BOOKINGS
            + " and lower(g.delivery_note) = lower(?) " + GROUP_BOOKINGS + ") b where b.correctable > 0)")
            .params(orderId, note).query(Boolean.class).single();
        if (duplicateNote) throw conflict("Diese Lieferscheinnummer ist für die Bestellung bereits gebucht.");
        int remaining = position.ordered() - position.received();
        if (quantity > remaining) {
            throw conflict("Die Buchung überschreitet die offene Menge von " + remaining + " Stück.");
        }
        int stockUpdated = db.sql("""
            update product set on_hand = on_hand + ? where sku = ? and on_hand <= ?
            """).params(quantity, position.sku(), Integer.MAX_VALUE - quantity).update();
        if (stockUpdated != 1) throw conflict("Der maximal speicherbare Lagerbestand würde überschritten.");
        updateReceived(orderId, quantity);
        db.sql("insert into goods_receipt (proposal_id, id, quantity, actor, delivery_note) values (?, ?, ?, ?, ?)")
            .params(orderId, receiptId, quantity, actor, note).update();
        audit(orderId, "GOODS_RECEIVED", actor, quantity + " Stück gebucht. Lieferschein " + note
            + ". Restmenge nach Buchung: " + (remaining - quantity) + " Stück.");
        return read(orderId);
    }

    @Transactional
    public Summary correct(UUID orderId, UUID receiptId, UUID correctionId, int quantity, String reason, String actor) {
        var position = lockPosition(orderId);
        String normalized = reason.strip();
        var existing = db.sql("select receipt_id, quantity, reason from goods_receipt_reversal where proposal_id = ? and id = ?")
            .params(orderId, correctionId).query(Correction.class).optional();
        if (existing.isPresent()) {
            if (!existing.get().equals(new Correction(receiptId, quantity, normalized))) {
                throw conflict("Diese Buchungs-ID wurde bereits für eine andere Gegenbuchung verwendet.");
            }
            return position.summary();
        }
        var original = db.sql(BOOKINGS + " and g.id = ? " + GROUP_BOOKINGS).params(orderId, receiptId)
            .query(Booking.class).optional().orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Die ursprüngliche Buchung wurde nicht gefunden."));
        if (quantity > original.correctable()) {
            throw conflict("Für diese Buchung sind noch " + original.correctable() + " Stück korrigierbar.");
        }
        int stockUpdated = db.sql("update product set on_hand = on_hand - ? where sku = ? and on_hand >= ?")
            .params(quantity, position.sku(), quantity).update();
        if (stockUpdated != 1) throw conflict("Die Gegenbuchung würde den Lagerbestand unter null senken.");
        updateReceived(orderId, -quantity);
        db.sql("""
            insert into goods_receipt_reversal (proposal_id, id, receipt_id, quantity, reason, actor)
            values (?, ?, ?, ?, ?, ?)
            """).params(orderId, correctionId, receiptId, quantity, normalized, actor).update();
        audit(orderId, "GOODS_RECEIPT_CORRECTED", actor, quantity + " Stück aus Buchung " + receiptId
            + " zurückgebucht. Grund: " + normalized);
        return read(orderId);
    }

    private void updateReceived(UUID orderId, int delta) {
        db.sql("update inbound_order set received_quantity = received_quantity + ? where source_proposal = ?")
            .params(delta, orderId).update();
    }

    private void audit(UUID orderId, String action, String actor, String detail) {
        db.sql("insert into audit (proposal_id, action, actor, reason) values (?, ?, ?, ?)")
            .params(orderId, action, actor, detail).update();
    }

    private ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }
}
