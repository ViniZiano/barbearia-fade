package br.com.fade.barbearia.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Configuração da aplicação (prefixo {@code app}). Valores sensíveis vêm de variáveis de ambiente
 * (veja {@code application.yml}); nada é gravado em código.
 *
 * @param url origem pública do site (front-end), usada na verificação de origem, em links e no QR Code
 * @param jwtSecret segredo HS256 com pelo menos 32 caracteres; vazio gera um segredo aleatório a cada início
 * @param cronSecret segredo (mín. 32 caracteres) exigido em {@code POST /api/cron}
 */
@ConfigurationProperties(prefix = "app")
public record AppProperties(
        @DefaultValue("http://127.0.0.1:3000") String url,
        String jwtSecret,
        @DefaultValue("12") int sessionHours,
        @DefaultValue("24") int sessionMaxHours,
        @DefaultValue("false") boolean cookieSecure,
        String cronSecret,
        @DefaultValue List<String> allowedOrigins,
        @DefaultValue("false") boolean seedDemo,
        @DefaultValue Admin admin,
        @DefaultValue Mercadopago mercadopago,
        @DefaultValue Whatsapp whatsapp,
        @DefaultValue Twilio twilio,
        @DefaultValue Mail mail,
        @DefaultValue("true") boolean schedulerEnabled) {

    /** Primeiro administrador, criado na inicialização somente se ainda não existir nenhum usuário. */
    public record Admin(String name, String email, String password) {
        public boolean configured() {
            return email != null && !email.isBlank() && password != null && !password.isBlank();
        }
    }

    public record Mercadopago(
            String accessToken, String webhookSecret, @DefaultValue("https://api.mercadopago.com") String apiBase) {
        public boolean configured() {
            return accessToken != null && !accessToken.isBlank();
        }
    }

    /** Relay HTTPS privado que recebe {@code {id,to,text}} e entrega por um provedor oficial. */
    public record Whatsapp(String relayUrl, String relayToken) {
        public boolean configured() {
            return relayUrl != null && relayUrl.startsWith("https://") && relayToken != null && !relayToken.isBlank();
        }
    }

    /** Alternativa pronta ao relay: Twilio com dois Content Templates aprovados. */
    public record Twilio(
            String accountSid,
            String authToken,
            String whatsappFrom,
            String reminderContentSid,
            String waitlistContentSid) {
        public boolean configured() {
            return notBlank(accountSid) && notBlank(authToken) && notBlank(whatsappFrom)
                    && notBlank(reminderContentSid) && notBlank(waitlistContentSid);
        }

        private static boolean notBlank(String v) {
            return v != null && !v.isBlank();
        }
    }

    public record Mail(String from) {
        public boolean configured() {
            return from != null && !from.isBlank();
        }
    }

    /** WhatsApp pronto para envio: relay HTTPS privado ou Twilio com os dois templates aprovados. */
    public boolean whatsappConfigured() {
        return whatsapp.configured() || twilio.configured();
    }

    /** Sinal online: Mercado Pago com token, segredo do webhook e site em HTTPS. */
    public boolean paymentConfigured() {
        return mercadopago.configured()
                && mercadopago.webhookSecret() != null
                && !mercadopago.webhookSecret().isBlank()
                && url != null
                && url.startsWith("https://");
    }

    /** Origens aceitas em requisições que alteram dados feitas por navegador. */
    public List<String> trustedOrigins() {
        java.util.ArrayList<String> out = new java.util.ArrayList<>();
        out.add(originOf(url));
        if (allowedOrigins != null) {
            for (String o : allowedOrigins) {
                if (o != null && !o.isBlank()) {
                    out.add(originOf(o.trim()));
                }
            }
        }
        return out;
    }

    /** {@code scheme://host[:porta]} sem caminho nem barra final. */
    public static String originOf(String value) {
        try {
            java.net.URI uri = java.net.URI.create(value.trim());
            if (uri.getScheme() == null || uri.getHost() == null) {
                return value.trim();
            }
            return uri.getScheme() + "://" + uri.getHost() + (uri.getPort() > 0 ? ":" + uri.getPort() : "");
        } catch (IllegalArgumentException e) {
            return value.trim();
        }
    }

    /** URL pública da página de agendamento. */
    public String bookingUrl() {
        return originOf(url) + "/agendar";
    }
}
