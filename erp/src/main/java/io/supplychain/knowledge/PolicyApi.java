package io.supplychain.knowledge;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/policies")
class PolicyApi {
    private final PolicyKnowledge knowledge;
    private final PolicyAssistant assistant;

    PolicyApi(PolicyKnowledge knowledge, PolicyAssistant assistant) {
        this.knowledge = knowledge;
        this.assistant = assistant;
    }

    record Question(@NotBlank @Size(max = 300) String question) {}
    record Answer(String mode, PolicyKnowledge.Source selected, List<PolicyKnowledge.Source> sources) {}

    @PostMapping("/questions")
    Answer ask(@Valid @RequestBody Question question, Authentication user) {
        var query = question.question().strip();
        var sources = knowledge.find(query, purchasing(user));
        if (sources.isEmpty()) return new Answer("none", null, List.of());
        int selected = assistant.choose(query, sources);
        return new Answer(selected > 0 ? "model" : "search",
            sources.get(selected > 0 ? selected - 1 : 0), sources);
    }

    @GetMapping("/{document}/{version}/{section}")
    PolicyKnowledge.Source source(@PathVariable String document, @PathVariable int version,
                                  @PathVariable int section, Authentication user) {
        return knowledge.read(document, version, section, purchasing(user))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Policy section not available"));
    }

    private boolean purchasing(Authentication user) {
        return user.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_APPROVER"));
    }
}
