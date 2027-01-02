package io.supplychain.assistance;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import io.supplychain.assistance.Guide.Turn;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;

@RestController
class GuideState {
    private final JdbcClient db;
    private final ObjectMapper json;
    GuideState(JdbcClient db,ObjectMapper json){this.db=db;this.json=json;}

    record Snapshot(@NotNull @Size(max=3) List<@NotNull @Valid Turn> history) {}

    @GetMapping("/api/guide/memory")
    JsonNode memory(Principal user) throws java.io.IOException {
        return json.readTree(db.sql("select turns::text from guide_memory where account=?")
            .param(user.getName()).query(String.class).optional().orElse("[]"));
    }

    @PostMapping("/api/guide/memory")
    boolean save(@Valid @RequestBody Snapshot snapshot,Principal user) throws java.io.IOException {
        if(snapshot.history().isEmpty()){
            db.sql("delete from guide_memory where account=?").param(user.getName()).update();
        } else {
            db.sql("""
                insert into guide_memory(account,turns) values(?,cast(? as jsonb))
                on conflict(account) do update set turns=excluded.turns,saved_at=now()
                """).params(user.getName(),json.writeValueAsString(snapshot.history())).update();
        }
        return true;
    }


    record Risk(String sku,int available,int safety,long late,String advice){}
    @GetMapping("/api/guide/risks")
    List<Risk> risks(){
        return db.sql("""
            with risk as (
              select p.sku,p.on_hand-coalesce(c.reserved_stock,0) available,coalesce(c.safety_stock,0) safety,
                coalesce((select sum(ordered_quantity-received_quantity) from inbound_order i
                    where i.sku=p.sku and i.expected_on<current_date and received_quantity<ordered_quantity),0) late
              from product p left join procurement_policy c on p.sku=c.sku
            )
            select * from risk where available<=safety or late>0 order by available-safety,late desc,sku
            """).query((r,i)->new Risk(r.getString(1),r.getInt(2),r.getInt(3),r.getLong(4),
                r.getLong(4)>0?"Überfälligen Wareneingang klären und Liefertermin bestätigen.":"Nachschub und offene Bestellungen prüfen.")).list();
    }
}
