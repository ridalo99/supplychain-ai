package io.supplychain.delivery;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.supplychain.HttpClients;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
@ConditionalOnProperty(name = "supplychain.erp.provider", havingValue = "sandbox", matchIfMissing = true)
class SandboxGateway implements OrderGateway {
    private final RestClient client;
    private final ObjectMapper json;

    SandboxGateway(RestClient.Builder builder, ObjectMapper json,
                   @Value("${supplychain.partner-url}") String url) {
        this.client = HttpClients.internal(builder, url, Duration.ofSeconds(10));
        this.json = json;
    }

    record Receipt(String reference) {}

    @Override
    public String send(Delivery.Order order) {
        byte[] payload = json.valueToTree(order).toString().getBytes(StandardCharsets.UTF_8);
        var receipt = client.put().uri("/orders/{id}", order.id())
            .contentType(MediaType.APPLICATION_JSON).contentLength(payload.length)
            .body(payload).retrieve().body(Receipt.class);
        return receipt == null ? null : receipt.reference();
    }
}
