package io.supplychain.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
class Access {
    @Bean
    InMemoryUserDetailsManager demoUsers(@Value("${PLANNER_PASSWORD}") String planner,
                                         @Value("${APPROVER_PASSWORD}") String approver,
                                         @Value("${WAREHOUSE_PASSWORD:}") String warehouse,
                                         @Value("${AUDITOR_PASSWORD}") String auditor) {
        var encoder = new BCryptPasswordEncoder();
        var users = new InMemoryUserDetailsManager(
            User.withUsername("planner").password("{bcrypt}" + encoder.encode(planner)).roles("PLANNER").build(),
            User.withUsername("approver").password("{bcrypt}" + encoder.encode(approver)).roles("APPROVER").build(),
            User.withUsername("auditor").password("{bcrypt}" + encoder.encode(auditor)).roles("AUDITOR").build());
        if (!warehouse.isBlank()) {
            users.createUser(User.withUsername("warehouse").password("{bcrypt}" + encoder.encode(warehouse)).roles("WAREHOUSE").build());
        }
        return users;
    }

    @Bean
    SecurityFilterChain api(HttpSecurity http) throws Exception {
        return http
            // The demo API accepts Basic credentials from non-browser clients only.
            .csrf(csrf -> csrf.disable())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(rules -> rules
                .requestMatchers("/api/suppliers", "/api/suppliers/*").hasRole("APPROVER")
                .requestMatchers(HttpMethod.PUT, "/api/ingredients/*").hasAnyRole("PLANNER","WAREHOUSE")
                .requestMatchers(HttpMethod.PUT, "/api/cafe-reviews/*").hasRole("PLANNER")
                .requestMatchers(HttpMethod.POST, "/api/cafe-reviews/*/assistant").hasAnyRole("PLANNER","APPROVER")
                .requestMatchers(HttpMethod.POST, "/api/cafe-reviews/*/*").hasRole("APPROVER")
                .requestMatchers(HttpMethod.GET, "/api/cafe-reviews").hasAnyRole("PLANNER","APPROVER")
                .requestMatchers(HttpMethod.POST, "/api/proposals/*/approval", "/api/proposals/*/retry", "/api/proposals/*/rejection").hasRole("APPROVER")
                .requestMatchers(HttpMethod.POST, "/api/proposals/*/explanation", "/api/proposals/*/assistant").hasAnyRole("PLANNER", "APPROVER")
                .requestMatchers(HttpMethod.POST, "/api/policies/questions", "/api/guide", "/api/guide/memory", "/api/dashboard/summary").hasAnyRole("PLANNER", "APPROVER", "WAREHOUSE", "AUDITOR")
                .requestMatchers(HttpMethod.PUT, "/api/proposals/*/receipts/*",
                    "/api/proposals/*/receipts/*/corrections/*").hasRole("WAREHOUSE")
                .requestMatchers(HttpMethod.PUT, "/api/imports/*", "/api/proposals/*").hasRole("PLANNER")
                .requestMatchers(HttpMethod.GET, "/api/**", "/v3/api-docs").hasAnyRole("PLANNER", "APPROVER", "WAREHOUSE", "AUDITOR")
                .anyRequest().denyAll())
            .httpBasic(Customizer.withDefaults()).build();
    }
}
