package io.supplychain.imports;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonMappingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@Service
public class SalesImports {
    private static final DateTimeFormatter IMPORT_DATE = DateTimeFormatter.ofPattern("dd.MM.uuuu");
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
        validateTimeline(batch.days(), LocalDate.now(ZoneOffset.UTC));
        db.sql("select sku from product where sku = ?").param(batch.sku()).query(String.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Diese Artikelnummer ist im ERP nicht hinterlegt. Prüfe das Feld sku."));
        db.sql("insert into sales_import(id, sku, series) values (?, ?, cast(? as jsonb)) on conflict do nothing")
            .params(id, batch.sku(), json.valueToTree(batch.days()).toString()).update();
        if (!load(id).equals(batch)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Zu diesem Import gehören bereits andere Daten. Wähle die Datei neu aus.");
        }
        return new Receipt(id, batch.sku(), batch.days().size());
    }

    static void validateTimeline(List<Day> days, LocalDate today) {
        LocalDate previous = null;
        var seen = new HashSet<LocalDate>();
        for (var entry : days) {
            var date = entry.date();
            String formatted = date.format(IMPORT_DATE);
            if (date.getYear() < 1 || !date.isBefore(today)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Der " + formatted + " liegt außerhalb der abgeschlossenen Kalendertage. Entferne den Eintrag.");
            }
            if (!seen.add(date)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Der " + formatted + " kommt doppelt vor. Pro Tag ist genau ein Eintrag nötig.");
            }
            if (previous != null) {
                if (date.isBefore(previous)) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Der " + formatted + " steht nicht in Datumsreihenfolge. Sortiere die Einträge aufsteigend.");
                }
                var expected = previous.plusDays(1);
                if (!date.equals(expected)) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Der " + expected.format(IMPORT_DATE)
                        + " fehlt. Ergänze einen Eintrag, bei keinem Absatz mit 0 Stück.");
                }
            }
            previous = date;
        }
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


@Order(Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice(assignableTypes = ImportApi.class)
class ImportErrors {
    private static final String FILE_FORMAT = "Erwartet wird eine JSON-Datei mit sku und einer Liste days.";

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ProblemDetail invalidField(MethodArgumentNotValidException error) {
        var field = error.getBindingResult().getFieldErrors().stream()
            .map(org.springframework.validation.FieldError::getField).sorted().findFirst().orElse("");
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, fieldHelp(field));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ProblemDetail invalidJson(HttpMessageNotReadableException error) {
        var field = new StringBuilder();
        if (error.getCause() instanceof JsonMappingException mapping) {
            for (var part : mapping.getPath()) {
                if (part.getFieldName() != null) {
                    if (!field.isEmpty()) field.append('.');
                    field.append(part.getFieldName());
                } else if (part.getIndex() >= 0) {
                    field.append('[').append(part.getIndex()).append(']');
                }
            }
        }
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, fieldHelp(field.toString()));
    }

    private String fieldHelp(String field) {
        if (field.equals("sku")) return "Gib unter sku eine Artikelnummer mit höchstens 40 Zeichen an.";
        if (field.equals("days")) return "Die Liste days muss 28 bis 366 Tageswerte enthalten.";
        if (field.startsWith("days[")) {
            int end = field.indexOf(']');
            if (end > 5 && field.substring(5, end).matches("[0-9]{1,9}")) {
                int row = Integer.parseInt(field.substring(5, end)) + 1;
                return switch (field.substring(end + 1)) {
                    case ".date" -> "Tageswert " + row + ": Gib ein gültiges Datum im Format JJJJ-MM-TT an.";
                    case ".units" -> "Tageswert " + row + ": Gib eine ganze Stückzahl von 0 bis 100.000 an.";
                    default -> "Tageswert " + row + ": Jeder Eintrag braucht date und units.";
                };
            }
        }
        return FILE_FORMAT;
    }
}
