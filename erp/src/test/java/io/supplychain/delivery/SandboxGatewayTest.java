package io.supplychain.delivery;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

import static org.junit.jupiter.api.Assertions.assertEquals;

class SandboxGatewayTest {
    @Test
    void preservesExistingPutContract() throws Exception {
        var json = new ObjectMapper();
        var order = new Delivery.Order(UUID.randomUUID(), "BRG-6205", "SUP-1", 303);
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/orders/" + order.id(), exchange -> {
            assertEquals("PUT", exchange.getRequestMethod());
            assertEquals(json.valueToTree(order), json.readTree(exchange.getRequestBody()));
            byte[] body = "{\"reference\":\"ERP-demo\"}".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        try {
            var gateway = new SandboxGateway(RestClient.builder(), json,
                "http://127.0.0.1:" + server.getAddress().getPort());
            assertEquals("ERP-demo", gateway.send(order));
        } finally {
            server.stop(0);
        }
    }
}
