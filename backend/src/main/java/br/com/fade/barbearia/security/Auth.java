package br.com.fade.barbearia.security;

import br.com.fade.barbearia.domain.DomainException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Optional;

/** Acesso ao usuário autenticado e extração do token (cookie {@code ph_session} ou {@code Authorization: Bearer}). */
public final class Auth {
    public static final String COOKIE = "ph_session";
    static final String ATTRIBUTE = "fade.currentUser";

    private Auth() {
    }

    public static Optional<CurrentUser> current(HttpServletRequest request) {
        Object value = request.getAttribute(ATTRIBUTE);
        return value instanceof CurrentUser user ? Optional.of(user) : Optional.empty();
    }

    /** Exige sessão válida (401). */
    public static CurrentUser require(HttpServletRequest request) {
        return current(request).orElseThrow(() -> DomainException.unauthorized("Sua sessão expirou. Entre novamente."));
    }

    /** Exige sessão de administrador (401 sem sessão, 403 para outros papéis). */
    public static CurrentUser requireAdmin(HttpServletRequest request) {
        CurrentUser user = require(request);
        if (!user.isAdmin()) {
            throw DomainException.forbidden("Acesso restrito ao administrador.");
        }
        return user;
    }

    /** Token do cabeçalho Bearer ou, na falta dele, do cookie de sessão; {@code null} se não houver. */
    public static String token(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        if (header != null && header.regionMatches(true, 0, "Bearer ", 0, 7)) {
            String bearer = header.substring(7).trim();
            if (!bearer.isEmpty()) {
                return bearer;
            }
        }
        return cookie(request);
    }

    public static String cookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie c : cookies) {
            if (COOKIE.equals(c.getName()) && c.getValue() != null && !c.getValue().isEmpty()) {
                return c.getValue();
            }
        }
        return null;
    }
}
