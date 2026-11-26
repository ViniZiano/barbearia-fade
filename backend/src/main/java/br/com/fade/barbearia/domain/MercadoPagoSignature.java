package br.com.fade.barbearia.domain;

import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Validação da assinatura dos webhooks do Mercado Pago.
 * Manifesto assinado: {@code id:<data.id em minúsculas>;request-id:<x-request-id>;ts:<ts>;}
 * com HMAC-SHA256 e o segredo do webhook. Cabeçalho: {@code x-signature: ts=...,v1=...}.
 */
public final class MercadoPagoSignature {
    private MercadoPagoSignature() {
    }

    public static boolean verify(String dataId, String requestId, String signatureHeader, String secret) {
        if (dataId == null || dataId.isBlank() || requestId == null || requestId.isBlank()
                || signatureHeader == null || secret == null || secret.isEmpty()) {
            return false;
        }
        Map<String, String> parts = new LinkedHashMap<>();
        for (String piece : signatureHeader.split(",")) {
            String[] kv = piece.trim().split("=", 2);
            if (kv.length == 2) {
                parts.put(kv[0].trim(), kv[1].trim());
            }
        }
        String ts = parts.get("ts");
        String v1 = parts.get("v1");
        if (ts == null || !ts.matches("\\d+") || v1 == null || !v1.matches("(?i)[a-f0-9]{64}")) {
            return false;
        }
        try {
            String manifest = "id:" + dataId.toLowerCase() + ";request-id:" + requestId + ";ts:" + ts + ";";
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String expected = HexFormat.of().formatHex(mac.doFinal(manifest.getBytes(StandardCharsets.UTF_8)));
            return Hashing.constantTimeEquals(expected, v1.toLowerCase());
        } catch (java.security.GeneralSecurityException e) {
            return false;
        }
    }
}
