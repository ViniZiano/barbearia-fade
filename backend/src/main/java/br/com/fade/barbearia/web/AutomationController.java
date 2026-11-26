package br.com.fade.barbearia.web;

import br.com.fade.barbearia.config.AppProperties;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.RateLimiter;
import br.com.fade.barbearia.service.AutomationService;
import br.com.fade.barbearia.service.DepositService;
import br.com.fade.barbearia.service.Json;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Lembretes e lista de espera (rotina e convite de vaga) e sinal online (checkout e webhook). */
@RestController
@RequestMapping("/api")
public class AutomationController {
    private static final Logger LOG = LoggerFactory.getLogger(AutomationController.class);

    private final AutomationService automation;
    private final DepositService deposits;
    private final RateLimiter limiter;
    private final AppProperties props;
    private final Json json;

    public AutomationController(
            AutomationService automation, DepositService deposits, RateLimiter limiter, AppProperties props, Json json) {
        this.automation = automation;
        this.deposits = deposits;
        this.limiter = limiter;
        this.props = props;
        this.json = json;
    }

    /** Disparo externo da rotina (cron do servidor): {@code Authorization: Bearer <APP_CRON_SECRET>} com 32+ caracteres. */
    @PostMapping("/cron")
    public ResponseEntity<Map<String, Object>> cron(
            @RequestHeader(value = "Authorization", defaultValue = "") String authorization) {
        String expected = props.cronSecret();
        String provided = authorization.replaceFirst("^Bearer ", "");
        if (expected == null || expected.length() < 32 || !Hashing.constantTimeEquals(expected, provided)) {
            return ResponseEntity.status(401).body(Rows.of("error", "Acesso restrito."));
        }
        try {
            return ResponseEntity.ok(automation.run());
        } catch (RuntimeException e) {
            LOG.warn("Falha na rotina de automações: {}", e.getClass().getSimpleName());
            return ResponseEntity.status(500)
                    .body(Rows.of("error", "Falha no processamento. Consulte a fila de envios."));
        }
    }

    @GetMapping("/offer")
    public Map<String, Object> offer(@RequestParam(value = "token", defaultValue = "") String token) {
        limiter.check("offer-global", 1000);
        return automation.offer(token);
    }

    @PostMapping("/offer")
    public ResponseEntity<Map<String, Object>> accept(@RequestBody String raw) {
        limiter.check("offer-accept-global", 300);
        Payload p = Payload.parse(json.mapper(), raw);
        return ResponseEntity.status(201).body(automation.accept(p.str("token")));
    }

    @PostMapping("/deposit")
    public Map<String, Object> deposit(@RequestBody String raw) {
        limiter.check("deposit-global", 200);
        return deposits.createDeposit(Payload.parse(json.mapper(), raw).str("token"));
    }

    @PostMapping("/payments/webhook")
    public Map<String, Object> webhook(
            @RequestParam(value = "data.id", defaultValue = "") String dataId,
            @RequestHeader(value = "x-request-id", defaultValue = "") String requestId,
            @RequestHeader(value = "x-signature", defaultValue = "") String signature) {
        limiter.check("webhook-global", 600);
        return deposits.handleWebhook(dataId, requestId, signature);
    }
}
