package br.com.fade.barbearia.config;

import br.com.fade.barbearia.domain.Jwt;
import br.com.fade.barbearia.domain.RateLimiter;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration
public class AppConfig {
    private static final Logger LOG = LoggerFactory.getLogger(AppConfig.class);

    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }

    @Bean
    public Jwt jwt(AppProperties props) {
        String secret = props.jwtSecret();
        if (secret == null || secret.isBlank()) {
            byte[] random = new byte[48];
            new SecureRandom().nextBytes(random);
            LOG.warn("APP_JWT_SECRET não definido: usando um segredo temporário. "
                    + "As sessões serão invalidadas a cada reinício. Defina um segredo de 32+ caracteres em produção.");
            return new Jwt(java.util.Base64.getEncoder().encode(random));
        }
        byte[] bytes = secret.getBytes(StandardCharsets.UTF_8);
        if (bytes.length < 32) {
            throw new IllegalStateException("APP_JWT_SECRET deve ter pelo menos 32 caracteres.");
        }
        return new Jwt(bytes);
    }

    /** Limite de tentativas em memória (janela de 15 minutos). Em várias instâncias, limite também no proxy/WAF. */
    @Bean
    public RateLimiter rateLimiter(Clock clock) {
        return new RateLimiter(clock, Duration.ofMinutes(15));
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    /** Cliente HTTP compartilhado (Mercado Pago, WhatsApp, Twilio). */
    @Bean
    public HttpClient httpClient() {
        return HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    }
}
