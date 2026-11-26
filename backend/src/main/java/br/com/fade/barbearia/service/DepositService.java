package br.com.fade.barbearia.service;

import br.com.fade.barbearia.config.AppProperties;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.MercadoPagoSignature;
import br.com.fade.barbearia.web.Rows;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Sinal online via Mercado Pago (Checkout Pro). Integração prevista que AINDA PRECISA SER TESTADA contra o
 * ambiente de testes do provedor. A validação de assinatura do webhook, a conferência de valor e a idempotência
 * por pagamento estão cobertas por testes unitários; o fluxo HTTP real não foi exercitado.
 */
@Service
public class DepositService {
    private static final Logger LOG = LoggerFactory.getLogger(DepositService.class);

    private final AppProperties props;
    private final DepositStore store;
    private final HttpClient http;
    private final Json json;

    public DepositService(AppProperties props, DepositStore store, HttpClient http, Json json) {
        this.props = props;
        this.store = store;
        this.http = http;
        this.json = json;
    }

    /** Sinal online habilitado (Mercado Pago configurado, webhook com segredo e site em HTTPS). */
    public boolean enabled() {
        return props.paymentConfigured() && !props.seedDemo();
    }

    /** {@code POST /api/deposit}: cria (ou reaproveita) o checkout do sinal da reserva e devolve {@code {url}}. */
    public Map<String, Object> createDeposit(String token) {
        if (!enabled()) {
            throw new DomainException("O pagamento online ainda não está disponível.", 503);
        }
        DepositStore.Intent intent = store.prepare(token);
        if (intent.url() != null) {
            return Rows.of("url", intent.url());
        }
        String origin = AppProperties.originOf(props.url());
        String back = origin + "/reserva/" + token;
        Map<String, Object> item = Rows.of(
                "id", intent.orderId(),
                "title", "Sinal do atendimento · Fade",
                "quantity", 1,
                "currency_id", "BRL",
                "unit_price", java.math.BigDecimal.valueOf(intent.amount(), 2));
        Map<String, Object> body = Rows.of(
                "items", List.of(item),
                "external_reference", intent.orderId(),
                "notification_url", origin + "/api/payments/webhook",
                "back_urls", Rows.of("success", back, "pending", back, "failure", back),
                "auto_return", "approved",
                "expires", true,
                "expiration_date_to", Rows.iso(intent.start()));
        Map<String, Object> pref = call("POST", "/checkout/preferences", json.write(body), intent.orderId());
        URI checkout;
        try {
            checkout = URI.create(String.valueOf(pref.get("init_point")));
        } catch (IllegalArgumentException e) {
            throw new DomainException("Endereço de pagamento inválido.", 502);
        }
        String host = checkout.getHost() == null ? "" : checkout.getHost().toLowerCase();
        if (!"https".equalsIgnoreCase(checkout.getScheme()) || !host.matches("(.+\\.)?mercadopago\\.(com|com\\.br)")) {
            throw new DomainException("Endereço de pagamento inválido.", 502);
        }
        store.saveCheckout(intent.orderId(), String.valueOf(pref.get("id")), checkout.toString());
        return Rows.of("url", checkout.toString());
    }

    /** {@code POST /api/payments/webhook}: confere a assinatura, consulta o pagamento no provedor e concilia. */
    public Map<String, Object> handleWebhook(String dataId, String requestId, String signature) {
        if (!enabled()) {
            throw new DomainException("Pagamento indisponível.", 503);
        }
        if (dataId == null || !dataId.matches("(?i)[a-z0-9-]{1,100}")
                || !MercadoPagoSignature.verify(dataId, requestId, signature, props.mercadopago().webhookSecret())) {
            throw new DomainException("Assinatura inválida.", 401);
        }
        Map<String, Object> payment =
                call("GET", "/v1/payments/" + URLEncoder.encode(dataId, StandardCharsets.UTF_8), null, null);
        return store.reconcile(payment);
    }

    private Map<String, Object> call(String method, String path, String body, String idempotencyKey) {
        String base = props.mercadopago().apiBase();
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(base + path))
                .timeout(Duration.ofSeconds(15))
                .header("Authorization", "Bearer " + props.mercadopago().accessToken())
                .header("Content-Type", "application/json");
        if (idempotencyKey != null) {
            b.header("X-Idempotency-Key", idempotencyKey);
        }
        b.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        try {
            HttpResponse<String> r = http.send(b.build(), HttpResponse.BodyHandlers.ofString());
            if (r.statusCode() / 100 != 2) {
                LOG.warn("Mercado Pago respondeu {} em {}", r.statusCode(), path.split("/")[1]);
                throw new DomainException("Não foi possível conectar ao pagamento. Tente novamente.", 502);
            }
            return json.readMap(r.body());
        } catch (IOException e) {
            throw new DomainException("Não foi possível conectar ao pagamento. Tente novamente.", 502);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new DomainException("Não foi possível conectar ao pagamento. Tente novamente.", 502);
        }
    }
}
