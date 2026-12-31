package io.supplychain.cafe;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Testcontainers
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@SpringBootTest
@AutoConfigureMockMvc
class GastronomyPostgresIT {
    private static final String PASSWORD = UUID.randomUUID().toString();

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17-alpine");

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("PLANNER_PASSWORD", () -> PASSWORD);
        registry.add("APPROVER_PASSWORD", () -> PASSWORD);
        registry.add("AUDITOR_PASSWORD", () -> PASSWORD);
        registry.add("ERP_OLLAMA_MODEL", () -> "");
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcClient db;

    private String auth(String user) {
        return "Basic " + Base64.getEncoder().encodeToString(
            (user + ":" + PASSWORD).getBytes(StandardCharsets.UTF_8));
    }

    private ObjectNode draft() throws Exception {
        return (ObjectNode) json.readTree("""
            {"location":"Nord","day":"2026-12-15",
             "need":[3750,1500,1200,200,0,0],"stock":[2000,1000,1000,0,0,0],
             "ingredients":[
                {"id":"flour","name":"Mehl","unit":"g"},
                {"id":"mozzarella","name":"Mozzarella","unit":"g"},
                {"id":"sauce","name":"Tomatensauce","unit":"g"},
                {"id":"salami","name":"Salami","unit":"g"},
                {"id":"mushrooms","name":"Champignons","unit":"g"},
                {"id":"ham","name":"Schinken","unit":"g"}]}
            """);
    }

    @Test
    void persistsSixIngredientsAndRestrictsDecisionsToTheBuyer() throws Exception {
        String path = "/api/cafe-reviews/" + UUID.randomUUID();
        var body = draft();
        mvc.perform(put(path).header("Authorization", auth("planner"))
            .contentType("application/json").content(body.toString())).andExpect(status().isOk());
        mvc.perform(put(path).header("Authorization", auth("planner"))
            .contentType("application/json").content(body.toString())).andExpect(status().isOk());
        var changed = body.deepCopy();
        changed.withArray("need").set(0, json.getNodeFactory().numberNode(4000));
        mvc.perform(put(path).header("Authorization", auth("planner"))
            .contentType("application/json").content(changed.toString())).andExpect(status().isConflict());
        mvc.perform(put(path).header("Authorization", auth("approver"))
            .contentType("application/json").content(body.toString())).andExpect(status().isForbidden());
        mvc.perform(post(path + "/APPROVED").header("Authorization", auth("planner")))
            .andExpect(status().isForbidden());
        mvc.perform(post(path + "/APPROVED").header("Authorization", auth("approver")))
            .andExpect(status().isOk());
        mvc.perform(post(path + "/REJECTED").header("Authorization", auth("approver")))
            .andExpect(status().isConflict());
        var rows = json.readTree(mvc.perform(get("/api/cafe-reviews")
            .header("Authorization", auth("approver"))).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
        var stored = java.util.stream.StreamSupport.stream(rows.spliterator(), false)
            .filter(row -> row.path("id").asText().equals(path.substring(path.lastIndexOf('/') + 1)))
            .findFirst().orElseThrow();
        assertEquals(6, stored.path("payload").path("ingredients").size());
        assertEquals("Mehl", stored.path("payload").path("ingredients").get(0).path("name").asText());
        assertEquals("APPROVED", stored.path("decision").asText());
    }

    @Test
    void legacyCafePayloadCanStillBeReadAndReplayed() throws Exception {
        var id = UUID.randomUUID();
        String body = """
            {"location":"Nord","day":"2026-12-14","need":[300,2500,5],"stock":[100,2000,3]}
            """;
        db.sql("insert into cafe_review(id,payload,submitted_by) values (?,cast(? as jsonb),'planner')")
            .params(id, body).update();
        mvc.perform(put("/api/cafe-reviews/" + id).header("Authorization", auth("planner"))
            .contentType("application/json").content(body)).andExpect(status().isOk());
        String stored = db.sql("select payload::text from cafe_review where id=?")
            .param(id).query(String.class).single();
        assertFalse(json.readTree(stored).has("ingredients"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"missing-unit", "duplicate-id", "empty-name", "bad-unit", "wrong-size", "negative", "empty-ingredients"})
    void rejectsInvalidIngredientSnapshots(String problem) throws Exception {
        var body = draft();
        var ingredients = body.withArray("ingredients");
        var first = (ObjectNode) ingredients.get(0);
        switch (problem) {
            case "missing-unit" -> first.remove("unit");
            case "duplicate-id" -> ((ObjectNode) ingredients.get(1)).put("id", "flour");
            case "empty-name" -> first.put("name", " ");
            case "bad-unit" -> first.put("unit", "unknown");
            case "wrong-size" -> body.withArray("need").remove(0);
            case "negative" -> body.withArray("stock").set(0, json.getNodeFactory().numberNode(-1));
            case "empty-ingredients" -> ingredients.removeAll();
            default -> throw new IllegalArgumentException(problem);
        }
        var id = UUID.randomUUID();
        mvc.perform(put("/api/cafe-reviews/" + id).header("Authorization", auth("planner"))
            .contentType("application/json").content(body.toString())).andExpect(status().isBadRequest());
        assertEquals(0, db.sql("select count(*) from cafe_review where id=?")
            .param(id).query(Integer.class).single());
    }
}
