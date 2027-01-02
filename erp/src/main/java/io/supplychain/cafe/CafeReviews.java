package io.supplychain.cafe;

import java.security.Principal;
import io.supplychain.delivery.ErpNextGateway;
import java.util.Optional;
import io.supplychain.assistance.ProposalAssistant;
import org.springframework.security.core.Authentication;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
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
    private final ProposalAssistant assistant;
    private final Optional<ErpNextGateway> gateway;
    CafeReviews(JdbcClient db, ObjectMapper json, ProposalAssistant assistant, Optional<ErpNextGateway> gateway) {
        this.gateway=gateway;
        this.db=db; this.json=json; this.assistant=assistant;
    }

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
    Receipt submit(@PathVariable UUID id, @RequestBody Draft draft, Principal actor, @RequestParam(defaultValue="false") boolean saveDraft) throws Exception {
        int count = draft.ingredients() == null ? 3 : draft.ingredients().size();
        if (!validIngredients(draft.ingredients()) || !("Nord".equals(draft.location()) || "Sued".equals(draft.location())) ||
            draft.day()==null || !valid(draft.need(), count) || !valid(draft.stock(), count) ||
            !saveDraft && java.util.stream.IntStream.range(0,count).noneMatch(i -> draft.need().get(i)>draft.stock().get(i)))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String payload=json.writeValueAsString(draft);
        int saved=db.sql("""
            insert into cafe_review(id,payload,submitted_by,draft) values (?,cast(? as jsonb),?,?)
            on conflict(id) do update set draft=false,submitted_at=now()
            where cafe_review.draft and not excluded.draft and cafe_review.payload=excluded.payload
              and cafe_review.submitted_by=excluded.submitted_by
            """).params(id,payload,actor.getName(),saveDraft).update();
        if(saved==0 && !db.sql("select exists(select 1 from cafe_review where id=? and payload=cast(? as jsonb) and submitted_by=?)")
                .params(id,payload,actor.getName()).query(Boolean.class).single())
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        return new Receipt(id);
    }

    @GetMapping
    List<com.fasterxml.jackson.databind.JsonNode> list(Principal actor) {
        return db.sql("""
            select to_jsonb(r)::text from cafe_review r
            where not draft or submitted_by=?
            order by (decision is null) desc, submitted_at desc
            """).param(actor.getName()).query((rs,i)-> {
                try { return json.readTree(rs.getString(1)); }
                catch (java.io.IOException e) { throw new IllegalStateException(e); }
            }).list();
    }

    record Turn(@NotBlank @Size(max=300) String question, @NotBlank @Size(max=500) String answer) {}
    record Question(@NotBlank @Size(max=300) String question, @Size(max=3) List<@NotNull @Valid Turn> history) {}

    @PostMapping("/{id}/assistant")
    ProposalAssistant.Reply ask(@PathVariable UUID id, @Valid @RequestBody Question input,
                                @RequestParam(defaultValue="false") boolean nemotron, Authentication actor) throws Exception {
        var row = db.sql("select to_jsonb(r)::text from cafe_review r where id=? and (not draft or submitted_by=?)")
            .params(id,actor.getName()).query(String.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (ProposalAssistant.supplierSearch(input.question())) {
            boolean buyer = actor.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_APPROVER"));
            return ProposalAssistant.supplierHelp(buyer, true, "");
        }
        var record = json.readTree(row);
        var draft = json.treeToValue(record.path("payload"), Draft.class);
        var items = draft.ingredients() == null ? List.of(new Ingredient("coffee-beans","Kaffeebohnen","g"),
            new Ingredient("milk","Milch","ml"),new Ingredient("croissants","Croissants","Stk.")) : draft.ingredients();
        String status = record.path("draft").asBoolean() ? "Entwurf" : switch(record.path("decision").asText()) {
            case "APPROVED" -> "lokal freigegeben";
            case "REJECTED" -> "abgelehnt";
            default -> "beim Einkauf";
        };
        String profile = items.stream().anyMatch(i -> i.id().equals("flour")) ? "Pizzeria" : "Café";
        var evidence = new StringBuilder(profile + " " + (draft.location().equals("Nord") ? "Nord" : "Süd")
            + " · " + draft.day() + " · " + status + (record.hasNonNull("erp_reference") ? " · ERPNext-Entwurf " + record.path("erp_reference").asText() : "") + ". Kein Versand an Lieferanten.");
        for (int i=0; i<items.size(); i++) {
            var item=items.get(i);
            int need=draft.need().get(i), stock=draft.stock().get(i);
            evidence.append("\n%s: Bedarf %d %s, Bestand %d %s, offen %d %s."
                .formatted(item.name(),need,item.unit(),stock,item.unit(),Math.max(0,need-stock),item.unit()));
        }
        var query = new StringBuilder();
        if (input.history()!=null) for (var turn:input.history()) {
            query.append("Nur als Gesprächskontext: ").append(turn.question()).append(" / ").append(turn.answer()).append("\n");
        }
        return assistant.ingredients(query.append("Aktuelle Frage: ").append(input.question()).toString(), evidence.toString(), nemotron);
    }

    record Export(String reference) {}

    @PostMapping("/{id}/erpnext")
    @org.springframework.transaction.annotation.Transactional
    public Export export(@PathVariable UUID id) {
        var erp=gateway.orElseThrow(() -> new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE));
        var row=db.sql("select payload::text as body,erp_reference from cafe_review where id=? and decision='APPROVED' and not draft for update")
            .param(id).query((r,i)->new String[]{r.getString(1),r.getString(2)}).optional()
            .orElseThrow(()->new ResponseStatusException(HttpStatus.CONFLICT));
        if(row[1]!=null) return new Export(row[1]);
        Draft data;
        try {data=json.readValue(row[0], Draft.class);}
        catch(java.io.IOException e){throw new IllegalStateException(e);}
        var ingredients=data.ingredients()==null?List.of(new Ingredient("coffee-beans","Kaffeebohnen","g"),
            new Ingredient("milk","Milch","ml"),new Ingredient("croissants","Croissants","Stk.")):data.ingredients();
        var lines=new java.util.ArrayList<ErpNextGateway.Line>();
        for(int i=0;i<ingredients.size();i++){
            int qty=data.need().get(i)-data.stock().get(i);
            if(qty<=0) continue;
            var ingredient=ingredients.get(i);
            String unit=switch(ingredient.id()){
                case "milk" -> "ml";
                case "croissants" -> "Stk.";
                case "coffee-beans","flour","mozzarella","tomato-sauce","salami","mushrooms","ham" -> "g";
                default -> throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY);
            };
            if(!unit.equals(ingredient.unit())) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY);
            lines.add(new ErpNextGateway.Line(ingredient.id(),qty,unit.equals("Stk.")?"Nos":unit));
        }
        if(lines.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT);
        try {
            String reference=erp.food(id,lines);
            db.sql("update cafe_review set erp_reference=? where id=?").params(reference,id).update();
            return new Export(reference);
        } catch(org.springframework.web.client.RestClientException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
        }
    }

    @PostMapping("/{id}/{decision}")
    Receipt decide(@PathVariable UUID id, @PathVariable String decision, Principal actor) {
        if(!List.of("APPROVED","REJECTED").contains(decision))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        int changed=db.sql("update cafe_review set decision=?,decided_by=?,decided_at=now() where id=? and decision is null and not draft")
            .params(decision,actor.getName(),id).update();
        if(changed!=1) throw new ResponseStatusException(HttpStatus.CONFLICT);
        return new Receipt(id);
    }
}
