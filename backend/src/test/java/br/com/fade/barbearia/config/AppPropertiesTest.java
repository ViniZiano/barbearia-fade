package br.com.fade.barbearia.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;

class AppPropertiesTest {
    private static AppProperties props(String url, String token, String secret) {
        return new AppProperties(
                url, "", 12, 24, false, "", List.of(), false,
                new AppProperties.Admin("", "", ""),
                new AppProperties.Mercadopago(token, secret, "https://api.mercadopago.com"),
                new AppProperties.Whatsapp("", ""),
                new AppProperties.Twilio("", "", "", "", ""),
                new AppProperties.Mail(""),
                true);
    }

    @Test
    void bookingLinkUsesOriginWithoutTrailingPathOrSlash() {
        assertEquals("https://fade.com.br/agendar", props("https://fade.com.br/", "", "").bookingUrl());
        assertEquals("http://127.0.0.1:3000/agendar", props("http://127.0.0.1:3000/qualquer/coisa", "", "").bookingUrl());
    }

    @Test
    void onlinePaymentNeedsTokenWebhookSecretAndHttps() {
        assertTrue(props("https://fade.com.br", "tok", "seg").paymentConfigured());
        assertFalse(props("http://fade.com.br", "tok", "seg").paymentConfigured());
        assertFalse(props("https://fade.com.br", "tok", "").paymentConfigured());
        assertFalse(props("https://fade.com.br", "", "seg").paymentConfigured());
    }

    @Test
    void trustedOriginsIncludeSiteAndExtras() {
        AppProperties p = new AppProperties(
                "https://fade.com.br/x", "", 12, 24, false, "", List.of("https://www.fade.com.br/"), false,
                new AppProperties.Admin("", "", ""),
                new AppProperties.Mercadopago("", "", "https://api.mercadopago.com"),
                new AppProperties.Whatsapp("", ""),
                new AppProperties.Twilio("", "", "", "", ""),
                new AppProperties.Mail(""),
                true);
        assertEquals(List.of("https://fade.com.br", "https://www.fade.com.br"), p.trustedOrigins());
    }
}
