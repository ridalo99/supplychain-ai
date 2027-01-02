package io.supplychain.security;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class SessionApi {
    record Session(String username, boolean canPlan, boolean canApprove, boolean canAudit, boolean canReceive, boolean nemotronAvailable, boolean erpNext) {}

    @GetMapping("/api/session")
    Session session(Authentication user, @org.springframework.beans.factory.annotation.Value("${ERP_NVIDIA_FREE_KEY:}") String key,
        @org.springframework.beans.factory.annotation.Value("${supplychain.erp.provider:sandbox}") String provider) {
        return new Session(user.getName(),
            user.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_PLANNER")),
            user.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_APPROVER")),
            user.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_AUDITOR")),
            user.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_WAREHOUSE")), !key.isBlank(), "erpnext".equals(provider));
    }
}
