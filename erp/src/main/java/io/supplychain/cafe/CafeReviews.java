package io.supplychain.cafe;

import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.HashSet;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import com.fasterxml.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/cafe-reviews")
class CafeReviews {
    private final JdbcClient db;
    private final ObjectMapper json;
    CafeReviews(JdbcClient db, ObjectMapper json) { this.db=db; this.json=json; }

    record Ingredient(String id, String name, String unit) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Draft(String location, LocalDate day, List<Integer> need, List<Integer> stock,
                 List<Ingredient> ingredients) {}
    record Receipt(UUID id) {}

    private boolean valid(List<Integer> values, int count) {
        return values!=null && values.size()==count &&
            values.stream().allMatch(n -> n!=null && n>=0 && n<=999999999);
    }

    private boolean validIngredients(List<Ingredient> ingredients) {
        if (ingredients == null) return true;
        if (ingredients.isEmpty() || ingredients.size() > 20) return false;
        var ids = new HashSet<String>();
        for (var ingredient : ingredients) {
            if (ingredient == null || ingredient.id() == null
                || !ingredient.id().matches("[a-z][a-z0-9-]{0,59}")
                || !ids.add(ingredient.id()) || ingredient.name() == null
                || ingredient.name().isBlank() || ingredient.name().length() > 80
                || ingredient.unit() == null || !List.of("g", "ml", "Stk.").contains(ingredient.unit())) return false;
        }
        return true;
    }

    @PutMapping("/{id}")
    Receipt submit(@PathVariable UUID id, @RequestBody Draft draft, Principal actor) throws Exception {
        int count = draft.ingredients() == null ? 3 : draft.ingredients().size();
        if (!validIngredients(draft.ingredients()) || !("Nord".equals(draft.location()) || "Sued".equals(draft.location())) ||
            draft.day()==null || !valid(draft.need(), count) || !valid(draft.stock(), count) ||
            java.util.stream.IntStream.range(0,count).noneMatch(i -> draft.need().get(i)>draft.stock().get(i)))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String payload=json.writeValueAsString(draft);
        int saved=db.sql("""
            insert into cafe_review(id,payload,submitted_by) values (?,cast(? as jsonb),?)
            on conflict(id) do nothing
            """).params(id,payload,actor.getName()).update();
        if(saved==0 && !db.sql("select exists(select 1 from cafe_review where id=? and payload=cast(? as jsonb) and submitted_by=?)")
                .params(id,payload,actor.getName()).query(Boolean.class).single())
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        return new Receipt(id);
    }

    @GetMapping
    List<com.fasterxml.jackson.databind.JsonNode> list() {
        return db.sql("""
            select to_jsonb(r)::text from cafe_review r
            order by (decision is null) desc, submitted_at desc
            """).query((rs,i)-> {
                try { return json.readTree(rs.getString(1)); }
                catch (java.io.IOException e) { throw new IllegalStateException(e); }
            }).list();
    }

    @PostMapping("/{id}/{decision}")
    Receipt decide(@PathVariable UUID id, @PathVariable String decision, Principal actor) {
        if(!List.of("APPROVED","REJECTED").contains(decision))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        int changed=db.sql("update cafe_review set decision=?,decided_by=?,decided_at=now() where id=? and decision is null")
            .params(decision,actor.getName(),id).update();
        if(changed!=1) throw new ResponseStatusException(HttpStatus.CONFLICT);
        return new Receipt(id);
    }
}
