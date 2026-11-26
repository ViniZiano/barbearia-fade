package br.com.fade.barbearia.domain;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;

class SecurityTest {
    static final byte[] SECRET = "0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8);
    static final Instant NOW = Instant.parse("2026-11-20T12:00:00Z");

    // ---- JWT ----
    @Test
    void jwtRoundTripKeepsClaims() {
        Jwt jwt = new Jwt(SECRET);
        String token = jwt.issue(new Jwt.Claims("user-1", "ADMIN", "João \"PH\" Çelso", NOW, NOW.plusSeconds(3600)));
        Jwt.Claims claims = jwt.verify(token, NOW.plusSeconds(10));
        assertEquals("user-1", claims.subject());
        assertEquals("ADMIN", claims.role());
        assertEquals("João \"PH\" Çelso", claims.name());
        assertEquals(NOW.plusSeconds(3600), claims.expiresAt());
    }

    @Test
    void jwtRejectsTamperingExpiryAndOtherSecrets() {
        Jwt jwt = new Jwt(SECRET);
        String token = jwt.issue(new Jwt.Claims("user-1", "STAFF", "Ana", NOW, NOW.plusSeconds(60)));

        String[] parts = token.split("\\.");
        String forgedPayload = Base64.getUrlEncoder().withoutPadding().encodeToString(
                "{\"sub\":\"user-1\",\"role\":\"ADMIN\",\"name\":\"Ana\",\"iat\":0,\"exp\":9999999999}"
                        .getBytes(StandardCharsets.UTF_8));
        String forged = parts[0] + "." + forgedPayload + "." + parts[2];
        assertEquals(401, assertThrows(DomainException.class, () -> jwt.verify(forged, NOW)).status());

        DomainException expired = assertThrows(DomainException.class, () -> jwt.verify(token, NOW.plusSeconds(61)));
        assertEquals(401, expired.status());

        Jwt other = new Jwt("zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz".getBytes(StandardCharsets.UTF_8));
        assertThrows(DomainException.class, () -> other.verify(token, NOW));
        assertThrows(DomainException.class, () -> jwt.verify("lixo", NOW));
        assertThrows(DomainException.class, () -> jwt.verify(null, NOW));
    }

    @Test
    void jwtRejectsAlgNone() {
        Jwt jwt = new Jwt(SECRET);
        Base64.Encoder enc = Base64.getUrlEncoder().withoutPadding();
        String header = enc.encodeToString("{\"alg\":\"none\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
        String payload = enc.encodeToString(
                "{\"sub\":\"x\",\"role\":\"ADMIN\",\"name\":\"x\",\"iat\":0,\"exp\":9999999999}"
                        .getBytes(StandardCharsets.UTF_8));
        assertThrows(DomainException.class, () -> jwt.verify(header + "." + payload + ".", NOW));
    }

    @Test
    void jwtSecretMustBeLongEnough() {
        assertThrows(IllegalArgumentException.class, () -> new Jwt("curto".getBytes(StandardCharsets.UTF_8)));
    }

    // ---- Mercado Pago ----
    static String sign(String dataId, String requestId, String ts, String secret) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String manifest = "id:" + dataId.toLowerCase() + ";request-id:" + requestId + ";ts:" + ts + ";";
        return HexFormat.of().formatHex(mac.doFinal(manifest.getBytes(StandardCharsets.UTF_8)));
    }

    @Test
    void mercadoPagoSignatureIsVerifiedWithHmac() throws Exception {
        String v1 = sign("ABC123", "req-1", "1700000000", "segredo");
        String header = "ts=1700000000,v1=" + v1;
        assertTrue(MercadoPagoSignature.verify("ABC123", "req-1", header, "segredo"));
        assertTrue(MercadoPagoSignature.verify("abc123", "req-1", header, "segredo")); // id em minúsculas
        assertFalse(MercadoPagoSignature.verify("ABC123", "req-1", header, "outro-segredo"));
        assertFalse(MercadoPagoSignature.verify("ABC123", "req-2", header, "segredo"));
        assertFalse(MercadoPagoSignature.verify("ABC123", "req-1", "ts=1700000000,v1=zz", "segredo"));
        assertFalse(MercadoPagoSignature.verify("ABC123", "req-1", "", "segredo"));
        assertFalse(MercadoPagoSignature.verify("", "req-1", header, "segredo"));
        assertFalse(MercadoPagoSignature.verify("ABC123", "req-1", header, ""));
    }

    // ---- Limite de tentativas ----
    @Test
    void rateLimiterBlocksAfterTheLimitAndRecoversAfterTheWindow() {
        MutableClock clock = new MutableClock(NOW);
        RateLimiter limiter = new RateLimiter(clock, Duration.ofMinutes(15));
        for (int i = 0; i < 3; i++) {
            limiter.check("login:ana", 3);
        }
        DomainException blocked = assertThrows(DomainException.class, () -> limiter.check("login:ana", 3));
        assertEquals(429, blocked.status());
        limiter.check("login:bia", 3); // outra chave não é afetada
        clock.set(NOW.plus(Duration.ofMinutes(16)));
        limiter.check("login:ana", 3); // janela expirou
    }

    @Test
    void tokensAndIdsAreUnpredictableAndWellFormed() {
        assertEquals(32, Hashing.newId().length());
        String token = Hashing.newToken();
        assertEquals(43, token.length());
        assertTrue(token.matches("[A-Za-z0-9_-]+"));
        assertFalse(Hashing.newToken().equals(token));
        assertEquals(64, Hashing.sha256(token).length());
        assertEquals(Hashing.sha256("a"), Hashing.sha256("a"));
    }

    static final class MutableClock extends Clock {
        private Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        void set(Instant value) {
            this.now = value;
        }

        @Override
        public java.time.ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
