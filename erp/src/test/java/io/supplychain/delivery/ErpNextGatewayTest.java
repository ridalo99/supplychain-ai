package io.supplychain.delivery;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import static org.junit.jupiter.api.Assertions.*;

class ErpNextGatewayTest {
    @TempDir Path temp;
    private final ObjectMapper json = new ObjectMapper();
    private final Delivery.Order order = new Delivery.Order(UUID.randomUUID(), "BRG-6205", "SUP-1", 303);
    private final List<String> requests = new ArrayList<>();
    private HttpServer server;
    private ErpNextGateway gateway;
    private JsonNode stored;
    private int posts;
    private int writeStatus = 200;
    private int readStatus = 200;
    private boolean storeOnWrite = true;
    private boolean malformedSearch;
    private boolean duplicateSearch;
    private boolean timeoutAfterWrite;

    @BeforeEach
    void start() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/resource/Purchase Order", exchange -> {
            String method = exchange.getRequestMethod();
            String path = exchange.getRequestURI().getPath();
            requests.add(method + " " + path);
            int status = 200;
            String response;
            if (!"token demo-key:demo-secret".equals(exchange.getRequestHeaders().getFirst("Authorization"))) {
                status = 401;
                response = "{}";
            } else if (method.equals("POST")) {
                posts++;
                var body = json.readTree(exchange.getRequestBody());
                if (storeOnWrite) {
                    var document = body.deepCopy();
                    ((com.fasterxml.jackson.databind.node.ObjectNode) document).put("name", "PUR-ORD-0001");
                    stored = document;
                }
                if (timeoutAfterWrite) {
                    timeoutAfterWrite = false;
                    try {
                        Thread.sleep(5500);
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                    }
                }
                status = writeStatus;
                response = status == 200 ? json.createObjectNode().set("data", stored).toString() : "{}";
            } else if (path.endsWith("/PUR-ORD-0001")) {
                status = readStatus;
                response = json.createObjectNode().set("data", stored).toString();
            } else {
                if (malformedSearch) {
                    response = "{}";
                } else {
                    var rows = json.createArrayNode();
                    if (stored != null) rows.addObject().put("name", "PUR-ORD-0001");
                    if (duplicateSearch) rows.addObject().put("name", "PUR-ORD-0002");
                    response = json.createObjectNode().set("data", rows).toString();
                }
            }
            byte[] bytes = response.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        Path token = temp.resolve("token");
        Files.writeString(token, "demo-key:demo-secret\n");
        gateway = new ErpNextGateway(RestClient.builder(), json,
            "http://127.0.0.1:" + server.getAddress().getPort(), token.toString(), "Demo GmbH",
            "{\"BRG-6205\":\"ITEM-6205\"}", "{\"SUP-1\":\"Demo Supplier\"}");
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void createsDraftAndReadsItBackBeforeAcknowledging() {
        assertEquals("PUR-ORD-0001", gateway.send(order));
        assertEquals(0, stored.path("docstatus").intValue());
        assertEquals("Demo GmbH", stored.path("company").asText());
        assertEquals("Demo Supplier", stored.path("supplier").asText());
        assertEquals("ITEM-6205", stored.path("items").get(0).path("item_code").asText());
        assertEquals(303, stored.path("items").get(0).path("qty").intValue());
        assertEquals(order.id().toString(), stored.path("custom_supplychain_id").asText());
        assertEquals("GET /api/resource/Purchase Order/PUR-ORD-0001", requests.getLast());
        assertEquals(1, posts);
    }

    @Test
    void repetitionReusesExistingDraft() {
        String first = gateway.send(order);
        assertEquals(first, gateway.send(order));
        assertEquals(1, posts);
    }

    @Test
    void acceptedWriteWithErrorResponseIsReconciled() {
        writeStatus = 500;
        assertEquals("PUR-ORD-0001", gateway.send(order));
        assertEquals("PUR-ORD-0001", gateway.send(order));
        assertEquals(1, posts);
    }

    @Test
    void timeoutAfterAcceptanceReusesTheCreatedDraft() {
        timeoutAfterWrite = true;
        assertEquals("PUR-ORD-0001", gateway.send(order));
        assertEquals(1, posts);
    }

    @Test
    void unknownWriteOutcomeIsRetriedByExistingOutbox() {
        writeStatus = 503;
        storeOnWrite = false;
        assertEquals(503, assertThrows(RestClientResponseException.class,
            () -> gateway.send(order)).getStatusCode().value());
        writeStatus = 200;
        storeOnWrite = true;
        assertEquals("PUR-ORD-0001", gateway.send(order));
    }

    @Test
    void changedQuantityRequiresManualReconciliation() {
        gateway.send(order);
        var changed = new Delivery.Order(order.id(), order.sku(), order.supplier(), 304);
        assertEquals(409, assertThrows(RestClientResponseException.class,
            () -> gateway.send(changed)).getStatusCode().value());
        assertEquals(1, posts);
    }

    @Test
    void submittedDocumentRequiresManualReconciliation() {
        gateway.send(order);
        ((com.fasterxml.jackson.databind.node.ObjectNode) stored).put("docstatus", 1);
        assertEquals(409, assertThrows(RestClientResponseException.class,
            () -> gateway.send(order)).getStatusCode().value());
        assertEquals(1, posts);
    }

    @Test
    void missingMappingDoesNotContactErpNext() {
        var unknown = new Delivery.Order(order.id(), "UNKNOWN", order.supplier(), 303);
        assertEquals(422, assertThrows(RestClientResponseException.class,
            () -> gateway.send(unknown)).getStatusCode().value());
        assertTrue(requests.isEmpty());
    }

    @Test
    void malformedSearchDoesNotCreateDraft() {
        malformedSearch = true;
        assertThrows(RestClientException.class, () -> gateway.send(order));
        assertEquals(0, posts);
    }

    @Test
    void duplicateReferencesRequireManualReconciliation() {
        gateway.send(order);
        duplicateSearch = true;
        assertEquals(409, assertThrows(RestClientResponseException.class,
            () -> gateway.send(order)).getStatusCode().value());
        assertEquals(1, posts);
    }

    @Test
    void unreadableDraftDoesNotAcknowledgeDelivery() {
        readStatus = 503;
        assertEquals(503, assertThrows(RestClientResponseException.class,
            () -> gateway.send(order)).getStatusCode().value());
        readStatus = 200;
        assertEquals("PUR-ORD-0001", gateway.send(order));
        assertEquals(1, posts);
    }
}
