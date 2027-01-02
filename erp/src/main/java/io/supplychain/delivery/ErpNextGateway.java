package io.supplychain.delivery;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.supplychain.HttpClients;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

@Component
@ConditionalOnProperty(name = "supplychain.erp.provider", havingValue = "erpnext")
public class ErpNextGateway implements OrderGateway {
    private static final String RESOURCE = "/api/resource/Purchase Order";
    private static final String REFERENCE_FIELD = "custom_supplychain_id";
    private final RestClient client;
    private final ObjectMapper json;
    private final String company;
    private final Map<String, String> items;
    private final Map<String, String> suppliers;

    ErpNextGateway(RestClient.Builder builder, ObjectMapper json,
                   @Value("${ERPNEXT_URL}") String url,
                   @Value("${ERPNEXT_TOKEN_FILE}") String tokenFile,
                   @Value("${ERPNEXT_COMPANY}") String company,
                   @Value("${ERPNEXT_ITEM_MAPPING}") String itemMapping,
                   @Value("${ERPNEXT_SUPPLIER_MAPPING}") String supplierMapping) throws IOException {
        this.json = json;
        this.company = company;
        this.items = json.readValue(itemMapping, new TypeReference<Map<String, String>>() {});
        this.suppliers = json.readValue(supplierMapping, new TypeReference<Map<String, String>>() {});
        String token = Files.readString(Path.of(tokenFile)).strip();
        if (company.isBlank() || token.isBlank()) {
            throw new IllegalArgumentException("ERPNext company and token must be configured");
        }
        builder = builder.clone().defaultHeader(HttpHeaders.AUTHORIZATION, "token " + token);
        this.client = HttpClients.internal(builder, url, Duration.ofSeconds(5));
    }

    @Override
    public String send(Delivery.Order order) {
        String item = mapped(items, order.sku());
        String supplier = mapped(suppliers, order.supplier());
        return submit(order.id(), supplier, java.util.List.of(new Line(item, order.quantity(), null)));
    }

    public record Line(String item, int quantity, String unit) {}

    public String food(java.util.UUID id, java.util.List<Line> lines) {
        return submit(id, mapped(suppliers, "gastronomy"), lines.stream()
            .map(l -> new Line(mapped(items,l.item()),l.quantity(),l.unit())).toList());
    }

    private String submit(java.util.UUID id, String supplier, java.util.List<Line> expected) {
        JsonNode existing = find(id);
        if (existing != null) {
            return verify(existing, id, expected, supplier);
        }

        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        Map<String, Object> draft = Map.of(
            "docstatus", 0, "company", company, "supplier", supplier,
            "transaction_date", today.toString(), "schedule_date", today.plusDays(7).toString(),
            REFERENCE_FIELD, id.toString(),
            "items", expected.stream().map(l -> Map.of("item_code", l.item(), "qty", l.quantity(),
                                        "schedule_date", today.plusDays(7).toString())).toList());
        JsonNode response;
        try {
            response = client.post().uri(RESOURCE).contentType(MediaType.APPLICATION_JSON)
                .body(draft).retrieve().body(JsonNode.class);
        } catch (RestClientException failure) {
            // A timeout can follow a successful insert. Resolve the stable ID before retrying.
            existing = find(id);
            if (existing != null) {
                return verify(existing, id, expected, supplier);
            }
            throw failure;
        }
        JsonNode created = data(response);
        String name = created.path("name").asText("");
        if (name.isBlank()) {
            throw new RestClientException("ERPNext returned no document name");
        }
        return verify(read(name), id, expected, supplier);
    }

    private JsonNode find(java.util.UUID id) {
        String filters = json.valueToTree(new Object[][]{
            {REFERENCE_FIELD, "=", id.toString()}
        }).toString();
        JsonNode response = client.get().uri(builder -> builder.path(RESOURCE)
            .queryParam("filters", "{filters}").queryParam("fields", "[\"name\"]")
            .queryParam("limit_page_length", 2).build(filters))
            .retrieve().body(JsonNode.class);
        JsonNode matches = data(response);
        if (!matches.isArray()) {
            throw new RestClientException("ERPNext returned an invalid search result");
        }
        if (matches.size() > 1) {
            throw conflict();
        }
        if (matches.isEmpty()) {
            return null;
        }
        String name = matches.get(0).path("name").asText("");
        if (name.isBlank()) {
            throw new RestClientException("ERPNext returned no document name");
        }
        return read(name);
    }

    private JsonNode read(String name) {
        return data(client.get().uri(RESOURCE + "/{name}", name)
            .retrieve().body(JsonNode.class));
    }

    private JsonNode data(JsonNode response) {
        if (response == null || !response.hasNonNull("data")) {
            throw new RestClientException("ERPNext returned no data");
        }
        return response.get("data");
    }

    private String verify(JsonNode draft, java.util.UUID id, java.util.List<Line> expected, String supplier) {
        JsonNode lines = draft.path("items");
        if (!draft.path(REFERENCE_FIELD).asText().equals(id.toString())
                || !draft.path("company").asText().equals(company)
                || !draft.path("supplier").asText().equals(supplier)
                || !draft.path("docstatus").isIntegralNumber() || draft.path("docstatus").intValue() != 0
                || !lines.isArray() || lines.size() != expected.size()
                || draft.path("name").asText().isBlank()) {
            throw conflict();
        }
        for(int i=0;i<expected.size();i++) {
            var line=lines.get(i);
            var wanted=expected.get(i);
            if(!line.path("item_code").asText().equals(wanted.item())
                || !line.path("qty").isNumber()
                || line.path("qty").decimalValue().compareTo(BigDecimal.valueOf(wanted.quantity()))!=0
                || (wanted.unit()!=null && !wanted.unit().equals(line.path("uom").asText()))) throw conflict();
        }
        return draft.path("name").asText();
    }

    private String mapped(Map<String, String> mapping, String key) {
        String value = mapping.get(key);
        if (value == null || value.isBlank()) {
            throw new RestClientResponseException("Missing ERPNext mapping", 422, "Unprocessable Entity",
                null, null, null);
        }
        return value;
    }

    private RestClientResponseException conflict() {
        return new RestClientResponseException("ERPNext document requires manual reconciliation",
            409, "Conflict", null, null, null);
    }
}
