package io.supplychain.planning;

import com.fasterxml.jackson.databind.JsonNode;
import io.supplychain.HttpClients;
import io.supplychain.assistance.ProposalAssistant;
import io.supplychain.assistance.ProposalExplanation;
import io.supplychain.knowledge.PolicyKnowledge;
import io.supplychain.receiving.Receipts;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Size;
import io.supplychain.imports.SalesImports;
import io.supplychain.sourcing.SupplierOffers;
import io.supplychain.sourcing.DeliveryScenario;
import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

@Service
class Planning {
    private final SalesImports imports;
    private final SupplierOffers offers;
    private final JdbcClient db;
    private final RestClient forecast;

    Planning(SalesImports imports, SupplierOffers offers, JdbcClient db, RestClient.Builder builder, @Value("${supplychain.forecast-url}") String url) {
        this.imports = imports;
        this.offers = offers;
        this.db = db;
        this.forecast = HttpClients.internal(builder, url);
    }

    record Stock(String supplier, int onHand, int leadDays) {}
    record Forecast(String model, LocalDate cutoff, double demand, double candidateMae, double baselineMae) {}
    record Proposal(UUID id, String sku, String supplier, int onHand, int leadDays, int quantity,
                    String status, String externalReference, JsonNode forecast, JsonNode inventoryPosition) {}
    record InventoryPosition(int reserved, int safetyStock, long inbound, LocalDate horizonEnd) {}

    private final com.fasterxml.jackson.databind.ObjectMapper json = new com.fasterxml.jackson.databind.ObjectMapper();

    private Optional<Proposal> find(UUID id) {
        return db.sql("""
            select id, sku, supplier, on_hand, lead_days, quantity, status, external_reference, forecast::text, inventory_position::text
            from proposal where id = ?
            """).param(id).query((r, i) -> new Proposal(r.getObject(1, UUID.class), r.getString(2),
                r.getString(3), r.getInt(4), r.getInt(5), r.getInt(6), r.getString(7),
                r.getString(8), decode(r.getString(9)), decode(r.getString(10)))).optional();
    }

    private JsonNode decode(String value) {
        if (value == null) return null;
        try {
            return json.readTree(value);
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException("Invalid stored planning evidence", e);
        }
    }

    record Summary(UUID id, String sku, int quantity, String status) {}

    List<Summary> recent() {
        return db.sql("""
            select p.id, p.sku, p.quantity, p.status
            from sales_import i join proposal p on p.id = i.id
            order by i.created_at desc, i.id desc limit 25
            """).query((row, index) -> new Summary(row.getObject(1, UUID.class), row.getString(2),
                row.getInt(3), row.getString(4))).list();
    }

    Proposal read(UUID id) {
        return find(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Unknown proposal"));
    }

    List<SalesImports.Day> history(UUID id) {
        read(id);
        var days = imports.load(id).days();
        return days.subList(Math.max(0, days.size() - 28), days.size());
    }

    SupplierOffers.Comparison suppliers(UUID id) {
        var proposal = read(id);
        var cutoff = LocalDate.parse(proposal.forecast().path("cutoff").asText());
        return offers.compare(proposal.sku(), proposal.supplier(), proposal.quantity(), proposal.leadDays(), cutoff);
    }

    Proposal propose(UUID id) {
        return find(id).orElseGet(() -> calculate(id));
    }

    private Proposal calculate(UUID id) {
        var batch = imports.load(id);
        var stock = stock(batch.sku());
        Forecast prediction;
        JsonNode evidence;
        try {
            evidence = forecast.post().uri("/forecast")
                .body(Map.of("days", batch.days(), "horizon", stock.leadDays()))
                .retrieve().body(JsonNode.class);
            if (evidence == null || !evidence.path("demand").isNumber()
                || !evidence.path("candidateMae").isNumber() || !evidence.path("baselineMae").isNumber()) {
                throw new IllegalArgumentException("Invalid forecast response");
            }
            prediction = new Forecast(evidence.path("model").asText(),
                LocalDate.parse(evidence.path("cutoff").asText()), evidence.path("demand").asDouble(),
                evidence.path("candidateMae").asDouble(), evidence.path("baselineMae").asDouble());
            if (!prediction.cutoff().equals(batch.days().getLast().date())
                || !Double.isFinite(prediction.demand()) || prediction.demand() < 0
                || prediction.demand() > 10_000_000) {
                throw new IllegalArgumentException("Unexpected cutoff or demand");
            }
        } catch (RestClientException | IllegalArgumentException | java.time.DateTimeException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Forecast service failed", e);
        }
        var position = position(batch.sku(), prediction.cutoff().plusDays(stock.leadDays()));
        db.sql("""
            insert into proposal(id, sku, supplier, on_hand, lead_days, quantity, forecast, status, inventory_position)
            values (?, ?, ?, ?, ?, ?, cast(? as jsonb), 'PROPOSED', cast(? as jsonb))
            on conflict do nothing
            """).param(id).param(batch.sku()).param(stock.supplier()).param(stock.onHand()).param(stock.leadDays())
                .param(shortage(prediction.demand(), stock.onHand(), position))
                .param(evidence.toString()).param(position == null ? null : positionJson(position).toString()).update();
        return read(id);
    }

    private Stock stock(String sku) {
        return db.sql("select supplier, on_hand, lead_days from product where sku = ?")
            .param(sku).query((r, i) -> new Stock(r.getString(1), r.getInt(2), r.getInt(3))).single();
    }

    private InventoryPosition position(String sku, LocalDate horizonEnd) {
        return db.sql("""
            select policy.reserved_stock, policy.safety_stock,
                   coalesce(sum(inbound.ordered_quantity - inbound.received_quantity), 0)
            from procurement_policy policy
            left join inbound_order inbound on inbound.sku = policy.sku and inbound.expected_on <= ?
            where policy.sku = ?
            group by policy.sku, policy.reserved_stock, policy.safety_stock
            """).params(horizonEnd, sku).query((r, i) -> new InventoryPosition(
                r.getInt(1), r.getInt(2), r.getLong(3), horizonEnd)).optional().orElse(null);
    }

    private JsonNode positionJson(InventoryPosition position) {
        return json.valueToTree(Map.of("reserved", position.reserved(), "safetyStock", position.safetyStock(),
            "inbound", position.inbound(), "horizonEnd", position.horizonEnd().toString()));
    }

    static int shortage(double demand, int onHand) {
        return shortage(demand, onHand, null);
    }

    static int shortage(double demand, int onHand, InventoryPosition position) {
        long required = (long) Math.ceil(demand) - onHand;
        if (position != null) {
            required += (long) position.reserved() + position.safetyStock() - position.inbound();
        }
        return Math.toIntExact(Math.max(0, required));
    }

    private void commitInbound(Proposal proposal) {
        // Serialize coverage checks and new receipts for proposals of the same SKU.
        db.sql("select sku from product where sku = ? for update").param(proposal.sku())
            .query(String.class).single();
        var current = stock(proposal.sku());
        var snapshot = proposal.inventoryPosition();
        var horizonEnd = LocalDate.parse(proposal.forecast().path("cutoff").asText()).plusDays(proposal.leadDays());
        var expected = snapshot == null ? null : new InventoryPosition(snapshot.path("reserved").asInt(),
            snapshot.path("safetyStock").asInt(), snapshot.path("inbound").asLong(),
            LocalDate.parse(snapshot.path("horizonEnd").asText()));
        if ((expected != null && !expected.equals(position(proposal.sku(), horizonEnd)))
            || current.onHand() != proposal.onHand() || current.leadDays() != proposal.leadDays()
            || !current.supplier().equals(proposal.supplier())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Inventory position changed. Create a new proposal using the same sales series.");
        }
        db.sql("""
            insert into inbound_order(reference, sku, source_proposal, expected_on, ordered_quantity)
            values (?, ?, ?, ?, ?)
            """).params(proposal.id().toString(), proposal.sku(), proposal.id(), horizonEnd,
                proposal.quantity()).update();
    }

    @Transactional
    public Proposal approve(UUID id, String actor) {
        var status = db.sql("select status from proposal where id = ? for update").param(id)
            .query(String.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Unknown proposal"));
        var proposal = read(id);
        if (status.equals("REJECTED")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Rejected proposal cannot be approved");
        }
        if (!status.equals("PROPOSED")) {
            return proposal;
        }
        if (proposal.quantity() == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "No replenishment needed");
        }
        commitInbound(proposal);
        db.sql("update proposal set status = 'APPROVED' where id = ?").param(id).update();
        db.sql("insert into outbox(proposal_id) values (?)").param(id).update();
        db.sql("insert into audit(proposal_id, action, actor) values (?, 'APPROVED', ?)")
            .params(id, actor).update();
        return read(id);
    }

    @Transactional
    public Proposal retry(UUID id, String actor) {
        // Keep the worker's lock order. Reuse the original outbox row and partner order ID.
        boolean hasOutbox = db.sql("select proposal_id from outbox where proposal_id = ? for update")
            .param(id).query(UUID.class).optional().isPresent();
        var proposal = read(id);
        if (!hasOutbox || !proposal.status().equals("FAILED")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Only failed deliveries can be retried");
        }
        db.sql("update proposal set status = 'APPROVED' where id = ?").param(id).update();
        db.sql("""
            update outbox set attempts = 0, completed = false, due_at = now(), last_error = null
            where proposal_id = ?
            """).param(id).update();
        db.sql("insert into audit(proposal_id, action, actor) values (?, 'RETRY_REQUESTED', ?)")
            .params(id, actor).update();
        return read(id);
    }

    @Transactional
    public Proposal reject(UUID id, String actor, String reason) {
        read(id);
        int updated = db.sql("update proposal set status = 'REJECTED' where id = ? and status = 'PROPOSED'")
            .param(id).update();
        if (updated != 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Only draft proposals can be rejected");
        }
        db.sql("insert into audit(proposal_id, action, actor, reason) values (?, 'REJECTED', ?, ?)")
            .params(id, actor, reason.strip()).update();
        return read(id);
    }

    List<Map<String, Object>> audit(UUID id) {
        read(id);
        return db.sql("select action, actor, occurred_at, reason from audit where proposal_id = ? order by id")
            .param(id).query().listOfRows();
    }
}

@RestController
@RequestMapping("/api/proposals")
class ProposalApi {
    private final Planning planning;
    private final Worklist worklist;

    private final ProposalExplanation explanation;
    private final ProposalAssistant assistant;
    private final Receipts receipts;
    private final PolicyKnowledge policies;

    ProposalApi(Planning planning, ProposalExplanation explanation, Worklist worklist, ProposalAssistant assistant,
                Receipts receipts, PolicyKnowledge policies) {
        this.planning = planning;
        this.explanation = explanation;
        this.worklist = worklist;
        this.assistant = assistant;
        this.receipts = receipts;
        this.policies = policies;
    }

    @PutMapping("/{id}")
    Planning.Proposal propose(@PathVariable UUID id) {
        return planning.propose(id);
    }

    @GetMapping
    List<Planning.Summary> recent() {
        return planning.recent();
    }

    @GetMapping("/worklist")
    Worklist.Result worklist(@RequestParam(defaultValue = "ALL") Worklist.Queue queue,
                             @RequestParam(required = false) Worklist.Status status,
                             @RequestParam(defaultValue = "") @Size(max = 100) String q,
                             @RequestParam(defaultValue = "1") @Min(1) int page) {
        return worklist.find(queue, status, q, page);
    }

    @GetMapping("/{id}")
    Planning.Proposal read(@PathVariable UUID id) {
        return planning.read(id);
    }

    @PostMapping("/{id}/approval")
    Planning.Proposal approve(@PathVariable UUID id, Principal principal) {
        return planning.approve(id, principal.getName());
    }

    record Rejection(@NotBlank @Size(max = 500) String reason) {}

    @PostMapping("/{id}/rejection")
    Planning.Proposal reject(@PathVariable UUID id, Principal principal, @Valid @RequestBody Rejection rejection) {
        return planning.reject(id, principal.getName(), rejection.reason());
    }

    @PostMapping("/{id}/explanation")
    ProposalExplanation.Result explain(@PathVariable UUID id) {
        return explanation.explain(facts(planning.read(id)));
    }

    record Turn(@NotBlank @Size(max = 300) String question, @NotBlank @Size(max = 500) String answer) {}

    record AssistantQuestion(@NotBlank @Size(max = 300) String question, @Min(0) @Max(28) Integer delayDays, boolean review,
                             @Size(max = 3) List<@jakarta.validation.constraints.NotNull @Valid Turn> history) {
        String contextualQuestion() {
            if (history == null || history.isEmpty()) return question.strip();
            var text = new StringBuilder("Bisheriges Gespräch nur zur Auflösung von Bezügen, keine Faktenquelle. ")
                .append("Maßgeblich sind ausschließlich die aktuellen ERP-Daten.\n");
            for (var turn : history) {
                text.append("Frühere Frage: ").append(turn.question()).append("\nAntwort: ").append(turn.answer()).append("\n");
            }
            return text.append("Aktuelle Frage: ").append(question.strip()).toString();
        }
    }

    @PostMapping("/{id}/assistant")
    ProposalAssistant.Reply ask(@PathVariable UUID id, @Valid @RequestBody AssistantQuestion input, Authentication user, @RequestParam(defaultValue = "false") boolean nemotron) {
        var proposal = planning.read(id);
        boolean purchasing = user.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_APPROVER"));
        if (input.delayDays() == null && ProposalAssistant.supplierSearch(input.question())) {
            var best = planning.suppliers(id).offers().stream().filter(SupplierOffers.Offer::withinHorizon).findFirst();
            String comparison = best.map(o -> "Günstigstes rechtzeitiges Angebot für " + proposal.sku()
                + ": " + o.supplier() + " (" + o.netTotal().toPlainString() + " EUR netto für " + o.orderQuantity() + " Stück).")
                .orElse("Bezugslieferant für " + proposal.sku() + ": " + proposal.supplier() + ". Kein rechtzeitiges Vergleichsangebot hinterlegt.");
            return ProposalAssistant.supplierHelp(purchasing, false, comparison);
        }
        if (input.review() && input.delayDays() == null) {
            return assistant.review(input.contextualQuestion(), facts(proposal), proposal.forecast(), nemotron);
        }
        var selection = input.delayDays() == null ? assistant.select(input.question().strip())
            : assistant.selectDelay(input.delayDays());
        var result = switch (selection.tool()) {
            case RECEIVING -> {
                if (!proposal.status().equals("SENT")) {
                    yield assistant.reply(selection, "Der Wareneingang ist nach bestätigter ERP-Zustellung verfügbar.", null, null);
                }
                var stock = receipts.read(id);
                yield assistant.reply(selection,
                    "Bestellt: %d Stück. Eingegangen: %d Stück. Offen: %d Stück. Aktueller Lagerbestand: %d Stück."
                        .formatted(stock.ordered(), stock.received(), stock.remaining(), stock.onHand()), "receiving", null);
            }
            case DELAY -> scenario(proposal, input.delayDays(), selection, purchasing);
            case FACTS -> {
                var data = facts(proposal);
                String context = " Prognostizierter Bedarf: %s Stück. Bestand bei Planung: %d Stück."
                    .formatted(java.text.NumberFormat.getNumberInstance(java.util.Locale.GERMANY).format(data.demand()), data.onHand());
                yield assistant.reply(selection, explanation.factsOnly(data).interpretation() + context, "forecast", null);
            }
            case POLICY -> {
                var sources = policies.find(input.question(), purchasing);
                if (sources.isEmpty()) {
                    yield assistant.reply(selection, "In deinen verfügbaren Richtlinien wurde kein passender Abschnitt gefunden.", null, null);
                }
                var source = sources.getFirst();
                yield assistant.reply(selection, source.body(), null, source);
            }
        };
        return assistant.analyze(input.contextualQuestion(), result);
    }

    private ProposalAssistant.Reply scenario(Planning.Proposal proposal, Integer delayDays,
                                            ProposalAssistant.Selection selection, boolean purchasing) {
        if (!proposal.status().equals("PROPOSED") || proposal.quantity() <= 0) {
            return assistant.reply(selection, "Der Lieferverzug-Check ist bei offenen Vorschlägen mit Bestellbedarf verfügbar.",
                null, null);
        }
        if (delayDays == null) {
            return assistant.reply(selection, "Wähle im Lieferverzug-Check die Anzahl der Kalendertage aus.",
                null, null);
        }
        var cutoff = LocalDate.parse(proposal.forecast().path("cutoff").asText());
        var snapshot = proposal.inventoryPosition();
        var horizonEnd = snapshot == null ? cutoff.plusDays(proposal.leadDays())
            : LocalDate.parse(snapshot.path("horizonEnd").asText());
        var result = DeliveryScenario.compare(cutoff, horizonEnd, proposal.leadDays(), proposal.quantity(),
            delayDays, planning.suppliers(proposal.id()));
        String message = result.simulatedShortage() > 0
            ? "Die Lieferung liegt außerhalb des Planungshorizonts. Bis dahin bleiben %d Stück ungedeckt."
                .formatted(result.simulatedShortage())
            : "Die simulierte Lieferung deckt die Bestellmenge bis zum Planungshorizont.";
        return assistant.reply(selection, message, "forecast",
            policies.read("EINKAUF-01", 1, 1, purchasing).orElse(null), result);
    }

    private ProposalExplanation.Facts facts(Planning.Proposal proposal) {
        return new ProposalExplanation.Facts(
            proposal.sku(), proposal.quantity(), proposal.onHand(), proposal.leadDays(),
            proposal.supplier(), proposal.inventoryPosition(), proposal.forecast().path("demand").asDouble(),
            proposal.forecast().path("cutoff").asText(), planning.suppliers(proposal.id()).offers());
    }

    @PostMapping("/{id}/retry")
    Planning.Proposal retry(@PathVariable UUID id, Principal principal) {
        return planning.retry(id, principal.getName());
    }

    @GetMapping("/{id}/suppliers")
    SupplierOffers.Comparison suppliers(@PathVariable UUID id) {
        return planning.suppliers(id);
    }

    @GetMapping("/{id}/history")
    List<SalesImports.Day> history(@PathVariable UUID id) {
        return planning.history(id);
    }

    @GetMapping("/{id}/audit")
    List<Map<String, Object>> audit(@PathVariable UUID id) {
        return planning.audit(id);
    }
}
