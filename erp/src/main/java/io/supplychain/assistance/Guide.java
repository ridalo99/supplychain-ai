package io.supplychain.assistance;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
class Guide {
    private final ProposalAssistant assistant;
    private final BusinessFacts facts;
    Guide(ProposalAssistant assistant, BusinessFacts facts) { this.assistant = assistant; this.facts=facts; }

    record Turn(@NotBlank @Size(max=500) String question, @NotBlank @Size(max=900) String answer) {}
    record Request(@NotBlank @Size(max=500) String question, @Size(max=3) List<@Valid @NotNull Turn> history) {}
    record Answer(String message, String mode, String analysis, List<BusinessFacts.Candidate> candidates, List<String> tools) {
        Answer(String message,String mode){this(message,mode,null,List.of(),List.of());}
    }

    @PostMapping("/api/guide")
    Answer help(@Valid @RequestBody Request input, @RequestParam String page,
                @RequestParam(defaultValue="false") boolean cloud, Authentication user) {
        String role = user.getAuthorities().stream().map(a -> switch (a.getAuthority()) {
            case "ROLE_PLANNER" -> "Disposition";
            case "ROLE_APPROVER" -> "Einkauf";
            case "ROLE_WAREHOUSE" -> "Lager";
            default -> "Revision";
        }).findFirst().orElse("Revision");
        String lookup=input.question();
        if(input.history()!=null && !input.history().isEmpty() && lookup.matches("(?isu)^(und |warum|wieso|was davon|welche davon|was empfiehlst du|was heißt das).*")) {
            for(int i=input.history().size()-1;i>=0;i--) {
                String previous=input.history().get(i).question();
                if(!previous.matches("(?isu)^(und |warum|wieso|was davon|welche davon|was empfiehlst du|was heißt das).*")) {
                    if(!lookup.matches("(?isu).*(café|cafe|pizzeria|lager|sparen|bestellen).*"))
                        lookup=previous.replaceAll("(?iu)Nord|Süd|Sued","")+" "+lookup;
                    break;
                }
            }
        }
        var plan=assistant.plan(lookup,cloud);
        var data=facts.lookup(lookup,role,plan);
        if(data!=null) {
            String analysis=data.text().contains("\n") ? assistant.explainBusiness(lookup,data.text(),cloud) : null;
            String mode="ERP-Daten"+(plan.stream().anyMatch(data.tools()::contains)?" · KI-Auswahl":" · Direktabfrage");
            return new Answer(data.text(),mode+(analysis==null?"":cloud?" · NVIDIA":" · Lokale KI"),analysis,data.candidates(),data.tools());
        }
        String help = switch (page) {
            case "import" -> "Absatzimport: Verkaufsdaten prüfen, Zutatenbedarf für Café oder Pizzeria berechnen und als Entwurf speichern oder an den Einkauf senden.";
            case "partner" -> "Lieferanten: Nach Firma oder Artikelnummer suchen, Kontakte und Konditionen bearbeiten.";
            case "lager" -> "Lager & Bestände: Artikel prüfen. Die Rolle Lager kann unter Vorgänge offene Wareneingänge buchen.";
            case "wissen" -> "Einkaufswissen: Suche dort nach internen Richtlinien und lies den passenden Abschnitt.";
            case "vorgang" -> "Vorgangsdetails: Prüfe Status und ERP-Zustellung. Für konkrete Mengen nutze als Einkauf oder Disposition den Assistenten im Vorgang.";
            default -> "Vorgänge: Öffne die Bestellung. Der Einkauf prüft Freigaben und ERP-Zustellungen. Café und Pizzeria stehen unter Freigegebene Bestellungen.";
        };
        String context = "Rolle: " + role + ". Aktuelle Ansicht: " + help
            + " Alle Rollen: Vorgänge, Lager & Bestände, Einkaufswissen. Nur Einkauf: Lieferanten, Freigaben, Zustellung prüfen."
            + " Nur Disposition: Absatzimport. Gastronomie nur für Einkauf und Disposition, Freigabe ohne Versand.";
        var query = new StringBuilder();
        if (input.history()!=null) for (var turn:input.history())
            query.append("Frühere Frage: ").append(turn.question()).append("\nAntwort: ").append(turn.answer()).append("\n");
        query.append("Aktuelle Frage: ").append(input.question());
        String answer = assistant.guide(query.toString(), context, cloud);
        if (answer != null) return new Answer(answer, cloud ? "NVIDIA" : "Lokale KI");
        if (ProposalAssistant.supplierSearch(input.question()))
            return new Answer(ProposalAssistant.supplierHelp(role.equals("Einkauf"),false,"").message(),"Seitenhilfe");
        return new Answer("Die KI konnte gerade keine verlässliche Antwort liefern. " + help,"Seitenhilfe");
    }
}
