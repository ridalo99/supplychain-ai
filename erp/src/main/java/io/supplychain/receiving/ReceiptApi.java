package io.supplychain.receiving;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.security.Principal;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/proposals/{orderId}/receipts")
class ReceiptApi {
    private final Receipts receipts;

    ReceiptApi(Receipts receipts) {
        this.receipts = receipts;
    }

    record Booking(@NotNull @Positive Integer quantity, @Size(max = 80) String deliveryNote) {}
    record Correction(@NotNull @Positive Integer quantity, @NotBlank @Size(max = 300) String reason) {}

    @GetMapping
    Receipts.Summary read(@PathVariable UUID orderId) {
        return receipts.read(orderId);
    }

    @GetMapping("/bookings")
    List<Receipts.Booking> bookings(@PathVariable UUID orderId) {
        return receipts.bookings(orderId);
    }

    @PutMapping("/{receiptId}")
    Receipts.Summary book(@PathVariable UUID orderId, @PathVariable UUID receiptId,
                          @Valid @RequestBody Booking booking, Principal principal) {
        return receipts.book(orderId, receiptId, booking.quantity(), booking.deliveryNote(), principal.getName());
    }

    @PutMapping("/{receiptId}/corrections/{correctionId}")
    Receipts.Summary correct(@PathVariable UUID orderId, @PathVariable UUID receiptId, @PathVariable UUID correctionId,
                             @Valid @RequestBody Correction correction, Principal principal) {
        return receipts.correct(orderId, receiptId, correctionId, correction.quantity(), correction.reason(), principal.getName());
    }
}
