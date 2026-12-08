package io.supplychain.security;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class SessionApi {
    record Session(String username, boolean canPlan, boolean canApprove, boolean canAudit) {}

    @GetMapping("/api/session")
    Session session(Authentication user) {
        return new Session(user.getName(),
            user.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_PLANNER")),
            user.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_APPROVER")),
            user.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_AUDITOR")));
    }
}
