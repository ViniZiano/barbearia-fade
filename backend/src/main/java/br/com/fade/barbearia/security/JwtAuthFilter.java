package br.com.fade.barbearia.security;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Jwt;
import br.com.fade.barbearia.entity.AppUser;
import br.com.fade.barbearia.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import java.util.List;
import java.util.Optional;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Autentica pela assinatura do JWT e confirma no banco que o usuário ainda existe.
 * O papel vem do banco: rebaixar ou remover um usuário vale na hora, sem esperar o token expirar.
 * Token ausente ou inválido apenas deixa a requisição anônima; quem decide é a regra de autorização.
 */
public class JwtAuthFilter extends OncePerRequestFilter {
    private static final int MAX_TOKEN_LENGTH = 2000;

    private final Jwt jwt;
    private final Clock clock;
    private final UserRepository users;

    public JwtAuthFilter(Jwt jwt, Clock clock, UserRepository users) {
        this.jwt = jwt;
        this.clock = clock;
        this.users = users;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String token = Auth.token(request);
        if (token != null && token.length() <= MAX_TOKEN_LENGTH) {
            try {
                Jwt.Claims claims = jwt.verify(token, clock.instant());
                Optional<AppUser> found = users.findById(claims.subject());
                if (found.isPresent()) {
                    AppUser u = found.get();
                    CurrentUser user = new CurrentUser(u.getId(), u.getName(), u.getRole());
                    request.setAttribute(Auth.ATTRIBUTE, user);
                    SecurityContextHolder.getContext()
                            .setAuthentication(new UsernamePasswordAuthenticationToken(
                                    user, null, List.of(new SimpleGrantedAuthority("ROLE_" + u.getRole().name()))));
                }
            } catch (DomainException ignored) {
                // token inválido ou expirado: segue como anônimo
            }
        }
        try {
            chain.doFilter(request, response);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
