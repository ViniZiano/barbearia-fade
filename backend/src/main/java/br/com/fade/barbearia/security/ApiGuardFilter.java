package br.com.fade.barbearia.security;

import br.com.fade.barbearia.config.AppProperties;
import br.com.fade.barbearia.web.ApiErrors;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Proteções da API: sem cache nas respostas e verificação de origem nas requisições que alteram dados.
 *
 * <p>Regra de origem (defesa contra CSRF com cookie de sessão): se o navegador enviar {@code Origin}, ela
 * precisa estar na lista de origens confiáveis; sem {@code Origin}, a requisição só passa se não trouxer
 * o cookie de sessão. O webhook do Mercado Pago e o cron são chamadas entre servidores e ficam de fora
 * (têm assinatura/segredo próprios).
 */
public class ApiGuardFilter extends OncePerRequestFilter {
    private static final Set<String> SAFE = Set.of("GET", "HEAD", "OPTIONS");
    private static final Set<String> SERVER_TO_SERVER = Set.of("/api/payments/webhook", "/api/cron");

    private final List<String> trusted;

    public ApiGuardFilter(AppProperties props) {
        this.trusted = props.trustedOrigins();
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        response.setHeader("Cache-Control", "no-store");
        if (!SAFE.contains(request.getMethod()) && !SERVER_TO_SERVER.contains(request.getRequestURI())) {
            String origin = request.getHeader("Origin");
            boolean allowed = origin == null
                    ? Auth.cookie(request) == null
                    : trusted.contains(AppProperties.originOf(origin));
            if (!allowed) {
                ApiErrors.write(response, 403, "Origem não permitida.");
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
