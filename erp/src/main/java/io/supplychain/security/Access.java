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
                                         @Value("${AUDITOR_PASSWORD}") String auditor) {
        var encoder = new BCryptPasswordEncoder();
        return new InMemoryUserDetailsManager(
            User.withUsername("planner").password("{bcrypt}" + encoder.encode(planner)).roles("PLANNER").build(),
            User.withUsername("approver").password("{bcrypt}" + encoder.encode(approver)).roles("APPROVER").build(),
            User.withUsername("auditor").password("{bcrypt}" + encoder.encode(auditor)).roles("AUDITOR").build());
    }

    @Bean
    SecurityFilterChain api(HttpSecurity http) throws Exception {
        return http
            // The demo API accepts Basic credentials from non-browser clients only.
            .csrf(csrf -> csrf.disable())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(rules -> rules
                .requestMatchers(HttpMethod.POST, "/api/proposals/*/approval", "/api/proposals/*/retry", "/api/proposals/*/rejection").hasRole("APPROVER")
                .requestMatchers(HttpMethod.POST, "/api/proposals/*/explanation").hasAnyRole("PLANNER", "APPROVER")
                .requestMatchers(HttpMethod.PUT, "/api/imports/*", "/api/proposals/*").hasRole("PLANNER")
                .requestMatchers(HttpMethod.GET, "/api/**", "/v3/api-docs").hasAnyRole("PLANNER", "APPROVER", "AUDITOR")
                .anyRequest().denyAll())
            .httpBasic(Customizer.withDefaults()).build();
    }
}
