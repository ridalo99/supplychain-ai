package io.supplychain.imports;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@Service
public class SalesImports {
    private final JdbcClient db;
    private final ObjectMapper json;

    SalesImports(JdbcClient db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    public record Day(@NotNull LocalDate date, @NotNull @Min(0) @Max(100000) Integer units) {}
    public record Batch(@NotBlank @Size(max = 40) String sku,
                        @NotNull @Size(min = 28, max = 366) List<@NotNull @Valid Day> days) {}
    public record Receipt(UUID id, String sku, int days) {}

    @Transactional
    public Receipt importBatch(UUID id, Batch batch) {
        var previous = batch.days().getFirst().date();
        for (var day : batch.days().subList(1, batch.days().size())) {
            if (!day.date().equals(previous.plusDays(1))) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Days must be consecutive and ordered");
            }
            previous = day.date();
        }
        if (!previous.isBefore(LocalDate.now(ZoneOffset.UTC))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only completed UTC days are allowed");
        }
        db.sql("select sku from product where sku = ?").param(batch.sku()).query(String.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Unknown SKU"));
        db.sql("insert into sales_import(id, sku, series) values (?, ?, cast(? as jsonb)) on conflict do nothing")
            .params(id, batch.sku(), json.valueToTree(batch.days()).toString()).update();
        if (!load(id).equals(batch)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Import ID already has different data");
        }
        return new Receipt(id, batch.sku(), batch.days().size());
    }

    public Batch load(UUID id) {
        return db.sql("select sku, series::text from sales_import where id = ?").param(id)
            .query((row, index) -> new Batch(row.getString(1),
                json.convertValue(readTree(row.getString(2)), new TypeReference<List<Day>>() {})))
            .optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Unknown import"));
    }

    private com.fasterxml.jackson.databind.JsonNode readTree(String value) {
        try {
            return json.readTree(value);
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException("Invalid stored sales series", e);
        }
    }
}

@RestController
class ImportApi {
    private final SalesImports imports;

    ImportApi(SalesImports imports) {
        this.imports = imports;
    }

    @PutMapping("/api/imports/{id}")
    SalesImports.Receipt put(@PathVariable UUID id, @Valid @RequestBody SalesImports.Batch batch) {
        return imports.importBatch(id, batch);
    }
}
