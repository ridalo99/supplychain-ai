package io.supplychain.inventory;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/ingredients")
class Ingredients {
    private final JdbcClient db;
    Ingredients(JdbcClient db){ this.db=db; }
    record Stock(String sku,String name,String profile,String unit,Integer quantity,int version){}
    record Count(@NotNull @Min(0) @Max(999999999) Integer quantity,@Min(0) int version){}
    @GetMapping
    List<Stock> list(@RequestParam @Pattern(regexp="Nord|Sued") String location){
        return db.sql("""
            select i.sku,i.name,i.profile,i.unit,s.quantity,coalesce(s.version,0) as version
            from ingredient i left join ingredient_stock s on s.sku=i.sku and s.location=?
            order by i.profile,i.name
            """).param(location).query(Stock.class).list();
    }
    @PutMapping("/{sku}")
    boolean save(@PathVariable String sku,@RequestParam @Pattern(regexp="Nord|Sued") String location,
                 @Valid @RequestBody Count count){
        int changed=count.version()==0 ? db.sql("""
            insert into ingredient_stock(sku,location,quantity)
            select sku,?,? from ingredient where sku=? on conflict do nothing
            """).params(location,count.quantity(),sku).update()
            : db.sql("update ingredient_stock set quantity=?,version=version+1 where sku=? and location=? and version=?")
                .params(count.quantity(),sku,location,count.version()).update();
        if(changed!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);
        return true;
    }
}
