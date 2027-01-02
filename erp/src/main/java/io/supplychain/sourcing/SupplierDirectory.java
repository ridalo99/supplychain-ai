package io.supplychain.sourcing;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/suppliers")
class SupplierDirectory {
    private final JdbcClient db;
    SupplierDirectory(JdbcClient db) { this.db = db; }

    record Supplier(UUID id, String name, String email, String phone, Integer reliability, int version) {}
    record Product(String sku, String name, String profile, String unit) {}
    record Offer(@NotBlank @Size(max=100) String sku,
                 @NotNull @Positive @Digits(integer=8, fraction=2) BigDecimal price,
                 @Positive int minimum, @Min(1) @Max(365) int days) {}
    record Entry(Supplier supplier, List<Offer> offers) {}
    record Directory(List<Product> products, List<Entry> entries, boolean searchEnabled) {}
    record Edit(@Min(0) @Max(100) Integer reliability,@NotBlank @Size(max=100) String name, @NotNull @Email @Size(max=200) String email,
                @NotNull @Size(max=50) String phone, @Min(0) int version,
                @NotNull @Size(max=100) List<@NotNull @Valid Offer> offers) {}

    @GetMapping
    @Transactional(readOnly=true, isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Directory list() {
        var products = db.sql("select sku,name,'Industrie' as profile,'Stk.' as unit from product union all select sku,name,profile,purchase_unit from ingredient order by profile,sku").query(Product.class).list();
        var suppliers = db.sql("select * from supplier_directory order by lower(name)").query(Supplier.class).list();
        var offers = db.sql("select * from supplier_offer union all select * from ingredient_offer order by sku").query((rs,i) ->
            java.util.Map.entry(rs.getString("supplier"), new Offer(rs.getString("sku"),
                rs.getBigDecimal("unit_price_eur"), rs.getInt("minimum_quantity"), rs.getInt("lead_days"))))
            .list().stream().collect(java.util.stream.Collectors.groupingBy(java.util.Map.Entry::getKey,
                java.util.stream.Collectors.mapping(java.util.Map.Entry::getValue, java.util.stream.Collectors.toList())));
        return new Directory(products, suppliers.stream()
            .map(s -> new Entry(s, offers.getOrDefault(s.name(), List.of()))).toList(),true);
    }

    @PutMapping("/{id}")
    @Transactional
    public Supplier save(@PathVariable UUID id, @Valid @RequestBody Edit edit) {
        String name = edit.name().strip();
        if (edit.offers().stream().map(Offer::sku).distinct().count() != edit.offers().size())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        try {
            var previous = db.sql("select name from supplier_directory where id=? for update")
                .param(id).query(String.class).optional();
            var saved = db.sql("""
                insert into supplier_directory(id,name,email,phone,reliability,version)
                select ?,?,?,?,?,1 where ? = 0 or exists(select 1 from supplier_directory where id=?)
                on conflict(id) do update set name=excluded.name,email=excluded.email,phone=excluded.phone,reliability=excluded.reliability,
                    version=supplier_directory.version+1 where supplier_directory.version=?
                returning *
                """).params(id,name,edit.email().strip(),edit.phone().strip(),new org.springframework.jdbc.core.SqlParameterValue(java.sql.Types.INTEGER,edit.reliability()),edit.version(),id,edit.version())
                .query(Supplier.class).optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT));
            previous.filter(old -> !old.equals(name)).ifPresent(old ->
                db.sql("update product set supplier=? where supplier=?").params(name,old).update());
            for (var offer : edit.offers()) {
                boolean food=db.sql("select exists(select 1 from ingredient where sku=?)").param(offer.sku()).query(Boolean.class).single();
                int count = db.sql("""
                    insert into %s(sku,supplier,unit_price_eur,minimum_quantity,lead_days)
                    select sku,?,?,?,? from %s where sku=?
                    on conflict(sku,supplier) do update set unit_price_eur=excluded.unit_price_eur,
                        minimum_quantity=excluded.minimum_quantity,lead_days=excluded.lead_days
                    """.formatted(food?"ingredient_offer":"supplier_offer",food?"ingredient":"product")).params(name,offer.price(),offer.minimum(),offer.days(),offer.sku()).update();
                if (count != 1) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            }
            return saved;
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }
}
