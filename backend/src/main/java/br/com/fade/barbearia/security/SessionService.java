package br.com.fade.barbearia.security;

import br.com.fade.barbearia.config.AppProperties;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Jwt;
import br.com.fade.barbearia.entity.AppUser;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Service;

/**
 * Emissão e renovação de sessões (JWT). A sessão expira por inatividade ({@code app.session-hours}) e tem um
 * limite absoluto ({@code app.session-max-hours}) contado a partir do login: renovar nunca ultrapassa esse limite.
 */
@Service
public class SessionService {
    private final Jwt jwt;
    private final Clock clock;
    private final AppProperties props;

    public SessionService(Jwt jwt, Clock clock, AppProperties props) {
        this.jwt = jwt;
        this.clock = clock;
        this.props = props;
    }

    public String issue(AppUser user) {
        Instant now = clock.instant();
        return jwt.issue(new Jwt.Claims(user.getId(), user.getRole().name(), user.getName(), now, expiry(now, now)));
    }

    /** Nova sessão com o mesmo instante de login. Falha (401) se o limite absoluto já passou. */
    public String refresh(Jwt.Claims current, AppUser user) {
        Instant now = clock.instant();
        Instant limit = current.issuedAt().plus(Duration.ofHours(maxHours()));
        if (!now.isBefore(limit)) {
            throw DomainException.unauthorized("Sua sessão expirou. Entre novamente.");
        }
        return jwt.issue(new Jwt.Claims(
                user.getId(), user.getRole().name(), user.getName(), current.issuedAt(), expiry(now, current.issuedAt())));
    }

    public Jwt.Claims verify(String token) {
        return jwt.verify(token, clock.instant());
    }

    private Instant expiry(Instant now, Instant loggedInAt) {
        Instant idle = now.plus(Duration.ofHours(props.sessionHours()));
        Instant absolute = loggedInAt.plus(Duration.ofHours(maxHours()));
        return idle.isBefore(absolute) ? idle : absolute;
    }

    private long maxHours() {
        return Math.max(props.sessionHours(), props.sessionMaxHours());
    }

    /** Cookie HttpOnly/SameSite=Lax com a duração da sessão (o valor é o JWT). */
    public String cookie(String token) {
        return ResponseCookie.from(Auth.COOKIE, token)
                .httpOnly(true)
                .secure(props.cookieSecure())
                .sameSite("Lax")
                .path("/")
                .maxAge(Duration.ofHours(props.sessionHours()))
                .build()
                .toString();
    }

    public String clearCookie() {
        return ResponseCookie.from(Auth.COOKIE, "")
                .httpOnly(true)
                .secure(props.cookieSecure())
                .sameSite("Lax")
                .path("/")
                .maxAge(Duration.ZERO)
                .build()
                .toString();
    }
}
