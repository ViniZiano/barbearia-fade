package br.com.fade.barbearia.service;

import br.com.fade.barbearia.config.AppProperties;
import br.com.fade.barbearia.domain.MessageChannel;
import br.com.fade.barbearia.entity.OutboundMessage;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

/**
 * Entrega mensagens: e-mail (SMTP) e WhatsApp por relay HTTPS privado ou Twilio. Sem credenciais configuradas o
 * envio falha com mensagem clara e a mensagem permanece na fila para revisão; nada é enviado "por engano".
 */
@Service
public class MessageGateway {
    private static final Pattern TWILIO_SID = Pattern.compile("^AC[a-fA-F0-9]{32}$");

    private final AppProperties props;
    private final HttpClient http;
    private final ObjectProvider<JavaMailSender> mail;
    private final SettingsService settings;

    public MessageGateway(AppProperties props, HttpClient http, ObjectProvider<JavaMailSender> mail, SettingsService settings) {
        this.props = props;
        this.http = http;
        this.mail = mail;
        this.settings = settings;
    }

    /** Envia ou lança exceção. O chamador nunca registra o detalhe do erro do provedor no banco. */
    public void send(OutboundMessage m) throws IOException, InterruptedException {
        if (m.getChannel() == MessageChannel.EMAIL) {
            JavaMailSender sender = mail.getIfAvailable();
            if (sender == null || !props.mail().configured()) {
                throw new IllegalStateException("E-mail não configurado.");
            }
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(props.mail().from());
            msg.setTo(m.getDestination());
            msg.setSubject("Seu horário · " + settings.current().getName());
            msg.setText(m.getBody());
            sender.send(msg);
            return;
        }
        if (props.twilio().configured() && !props.whatsapp().configured()) {
            sendTwilio(m);
        } else {
            sendRelay(m);
        }
    }

    private void sendTwilio(OutboundMessage m) throws IOException, InterruptedException {
        AppProperties.Twilio t = props.twilio();
        if (!TWILIO_SID.matcher(t.accountSid()).matches()) {
            throw new IllegalStateException("Conta Twilio inválida.");
        }
        String contentSid = m.getWaitlistId() != null ? t.waitlistContentSid() : t.reminderContentSid();
        Map<String, String> form = new LinkedHashMap<>();
        form.put("From", t.whatsappFrom());
        form.put("To", "whatsapp:+55" + m.getDestination());
        form.put("ContentSid", contentSid);
        form.put("ContentVariables", m.getPayload() == null ? "{}" : m.getPayload());
        StringBuilder body = new StringBuilder();
        form.forEach((k, v) -> {
            if (body.length() > 0) {
                body.append('&');
            }
            body.append(URLEncoder.encode(k, StandardCharsets.UTF_8)).append('=')
                    .append(URLEncoder.encode(v, StandardCharsets.UTF_8));
        });
        String auth = Base64.getEncoder().encodeToString((t.accountSid() + ":" + t.authToken()).getBytes(StandardCharsets.UTF_8));
        HttpRequest request = HttpRequest.newBuilder(URI.create("https://api.twilio.com/2010-04-01/Accounts/" + t.accountSid() + "/Messages.json"))
                .timeout(Duration.ofSeconds(15))
                .header("Authorization", "Basic " + auth)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                .build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() / 100 != 2) {
            throw new IllegalStateException("Twilio recusou o envio.");
        }
    }

    private void sendRelay(OutboundMessage m) throws IOException, InterruptedException {
        AppProperties.Whatsapp w = props.whatsapp();
        if (!w.configured()) {
            throw new IllegalStateException("Configure o provedor de WhatsApp.");
        }
        String json = "{\"id\":" + quote(m.getId()) + ",\"to\":" + quote("55" + m.getDestination()) + ",\"text\":" + quote(m.getBody()) + "}";
        HttpRequest request = HttpRequest.newBuilder(URI.create(w.relayUrl()))
                .timeout(Duration.ofSeconds(15))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + w.relayToken())
                .header("Idempotency-Key", m.getId())
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() / 100 != 2) {
            throw new IllegalStateException("O provedor recusou o envio.");
        }
    }

    /** String JSON escapada (sem depender de bibliotecas, para o corpo do relay). */
    static String quote(String value) {
        StringBuilder sb = new StringBuilder("\"");
        for (char c : value.toCharArray()) {
            switch (c) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                }
            }
        }
        return sb.append('"').toString();
    }
}
