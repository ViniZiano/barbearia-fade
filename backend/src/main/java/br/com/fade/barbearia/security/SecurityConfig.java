package br.com.fade.barbearia.security;

import br.com.fade.barbearia.config.AppProperties;
import br.com.fade.barbearia.domain.Jwt;
import br.com.fade.barbearia.repository.UserRepository;
import br.com.fade.barbearia.web.ApiErrors;
import java.time.Clock;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

/**
 * Segurança sem estado (JWT em cookie HttpOnly ou cabeçalho Bearer).
 * Rotas públicas são as mesmas do site (agendamento, link da reserva, oferta da lista de espera, webhook, login);
 * todo o restante de {@code /api} exige administrador.
 */
@Configuration
@EnableWebSecurity
public class SecurityConfig {
    static final String[] PUBLIC = {
        "/api/public", "/api/public/**", "/api/slots", "/api/reservation", "/api/offer", "/api/me",
        "/api/login", "/api/logout", "/api/book", "/api/waitlist", "/api/deposit",
        "/api/payments/webhook", "/api/cron", "/api/share/qr.png", "/api/share/qr.svg",
        "/actuator/health", "/actuator/health/**"
    };

    @Bean
    public SecurityFilterChain filterChain(
            HttpSecurity http, Jwt jwt, Clock clock, UserRepository users, AppProperties props) throws Exception {
        http.csrf(AbstractHttpConfigurer::disable)
                .cors(c -> c.configurationSource(corsSource(props)))
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(e -> e.authenticationEntryPoint((req, res, ex) ->
                                ApiErrors.write(res, 401, "Sua sessão expirou. Entre novamente."))
                        .accessDeniedHandler((req, res, ex) ->
                                ApiErrors.write(res, 403, "Acesso restrito ao administrador.")))
                .authorizeHttpRequests(a -> {
                    a.requestMatchers(PUBLIC).permitAll();
                    a.requestMatchers("/api/**").hasRole("ADMIN");
                    a.anyRequest().denyAll();
                })
                .addFilterBefore(new ApiGuardFilter(props), UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(new JwtAuthFilter(jwt, clock, users), UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    private static CorsConfigurationSource corsSource(AppProperties props) {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(props.trustedOrigins());
        cors.setAllowedMethods(List.of("GET", "POST", "OPTIONS"));
        cors.setAllowedHeaders(List.of("Content-Type", "Authorization"));
        cors.setAllowCredentials(true);
        cors.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", cors);
        return source;
    }
}
