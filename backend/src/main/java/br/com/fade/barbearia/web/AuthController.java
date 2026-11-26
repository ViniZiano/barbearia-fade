package br.com.fade.barbearia.web;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.RateLimiter;
import br.com.fade.barbearia.domain.UserRole;
import br.com.fade.barbearia.entity.AppUser;
import br.com.fade.barbearia.repository.UserRepository;
import br.com.fade.barbearia.security.Auth;
import br.com.fade.barbearia.security.CurrentUser;
import br.com.fade.barbearia.security.SessionService;
import br.com.fade.barbearia.service.Json;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Sessão do administrador: {@code /api/me}, {@code /api/login} e {@code /api/logout} (cookie HttpOnly {@code ph_session}). */
@RestController
@RequestMapping("/api")
public class AuthController {
    /** Hash descartável para gastar o mesmo tempo quando o e-mail não existe (evita revelar contas). */
    private static final String DUMMY_HASH = "$2a$12$C6UzMDM.H6dfI/f/IKcEeO5h0u0KjJ0v1Qy2cYb1u8m3mZ0pQjL7S";

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final SessionService sessions;
    private final RateLimiter limiter;
    private final Json json;

    public AuthController(UserRepository users, PasswordEncoder encoder, SessionService sessions, RateLimiter limiter, Json json) {
        this.users = users;
        this.encoder = encoder;
        this.sessions = sessions;
        this.limiter = limiter;
        this.json = json;
    }

    @GetMapping("/me")
    public Map<String, Object> me(HttpServletRequest request) {
        Optional<CurrentUser> user = Auth.current(request);
        return Rows.of("user", user.map(CurrentUser::view).orElse(null), "demo", false);
    }

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(@RequestBody String raw) {
        Payload p = Payload.parse(json.mapper(), raw);
        String email = p.text("email", 200, "").trim().toLowerCase();
        limiter.check("login-global", 100);
        limiter.check("login:" + email, 10);
        String password = p.text("password", 201, "");
        AppUser user = users.findByEmailIgnoreCase(email).orElse(null);
        String hash = user == null ? DUMMY_HASH : user.getPasswordHash();
        boolean matches = password.length() <= 200 && !password.isEmpty() && safeMatches(password, hash);
        if (user == null || !matches) {
            throw DomainException.unauthorized("E-mail ou senha incorretos.");
        }
        if (user.getRole() != UserRole.ADMIN) {
            throw DomainException.forbidden("Acesso restrito ao administrador.");
        }
        limiter.reset("login:" + email);
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, sessions.cookie(sessions.issue(user)))
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(Rows.ok());
    }

    @PostMapping("/logout")
    public ResponseEntity<Map<String, Object>> logout() {
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, sessions.clearCookie()).body(Rows.ok());
    }

    private boolean safeMatches(String password, String hash) {
        try {
            return encoder.matches(password, hash);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }
}
