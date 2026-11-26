package br.com.fade.barbearia.domain;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * JWT HS256 mínimo (RFC 7519), sem dependências externas.
 * Rejeita algoritmo diferente de HS256 (inclusive "none"), assinatura inválida e token expirado.
 */
public final class Jwt {
    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DECODER = Base64.getUrlDecoder();
    private static final String HEADER = ENCODER.encodeToString(
            "{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));

    private final byte[] secret;

    public Jwt(byte[] secret) {
        if (secret == null || secret.length < 32) {
            throw new IllegalArgumentException("O segredo do JWT deve ter pelo menos 32 bytes.");
        }
        this.secret = secret.clone();
    }

    public record Claims(String subject, String role, String name, Instant issuedAt, Instant expiresAt) {
    }

    public String issue(Claims claims) {
        String payload = "{\"sub\":" + quote(claims.subject())
                + ",\"role\":" + quote(claims.role())
                + ",\"name\":" + quote(claims.name())
                + ",\"iat\":" + claims.issuedAt().getEpochSecond()
                + ",\"exp\":" + claims.expiresAt().getEpochSecond() + "}";
        String unsigned = HEADER + "." + ENCODER.encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        return unsigned + "." + sign(unsigned);
    }

    public Claims verify(String token, Instant now) {
        if (token == null) {
            throw invalid();
        }
        String[] parts = token.split("\\.", -1);
        if (parts.length != 3 || !HEADER.equals(parts[0])) {
            throw invalid();
        }
        String expected = sign(parts[0] + "." + parts[1]);
        if (!Hashing.constantTimeEquals(expected, parts[2])) {
            throw invalid();
        }
        Map<String, String> payload;
        try {
            payload = parseFlatObject(new String(DECODER.decode(parts[1]), StandardCharsets.UTF_8));
        } catch (RuntimeException e) {
            throw invalid();
        }
        String sub = payload.get("sub");
        String exp = payload.get("exp");
        if (sub == null || exp == null || !exp.matches("\\d{1,12}")) {
            throw invalid();
        }
        Instant expiresAt = Instant.ofEpochSecond(Long.parseLong(exp));
        if (!now.isBefore(expiresAt)) {
            throw new DomainException("Sua sessão expirou. Entre novamente.", 401);
        }
        String iat = payload.getOrDefault("iat", "0");
        return new Claims(
                sub,
                payload.getOrDefault("role", ""),
                payload.getOrDefault("name", ""),
                Instant.ofEpochSecond(iat.matches("\\d{1,12}") ? Long.parseLong(iat) : 0),
                expiresAt);
    }

    private static DomainException invalid() {
        return new DomainException("Entre na sua conta para continuar.", 401);
    }

    private String sign(String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return ENCODER.encodeToString(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    static String quote(String value) {
        StringBuilder sb = new StringBuilder("\"");
        for (char c : (value == null ? "" : value).toCharArray()) {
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

    /** Lê um objeto JSON plano (valores texto ou número). Suficiente para as claims emitidas aqui. */
    static Map<String, String> parseFlatObject(String json) {
        Map<String, String> out = new LinkedHashMap<>();
        int[] pos = {0};
        skipSpaces(json, pos);
        expect(json, pos, '{');
        skipSpaces(json, pos);
        if (json.charAt(pos[0]) == '}') {
            return out;
        }
        while (true) {
            skipSpaces(json, pos);
            String key = readString(json, pos);
            skipSpaces(json, pos);
            expect(json, pos, ':');
            skipSpaces(json, pos);
            String value;
            if (json.charAt(pos[0]) == '"') {
                value = readString(json, pos);
            } else {
                int start = pos[0];
                while (pos[0] < json.length() && ",}".indexOf(json.charAt(pos[0])) < 0) {
                    pos[0]++;
                }
                value = json.substring(start, pos[0]).trim();
            }
            out.put(key, value);
            skipSpaces(json, pos);
            char next = json.charAt(pos[0]++);
            if (next == '}') {
                return out;
            }
            if (next != ',') {
                throw new IllegalArgumentException("JSON inválido");
            }
        }
    }

    private static void skipSpaces(String s, int[] pos) {
        while (pos[0] < s.length() && Character.isWhitespace(s.charAt(pos[0]))) {
            pos[0]++;
        }
    }

    private static void expect(String s, int[] pos, char c) {
        if (s.charAt(pos[0]++) != c) {
            throw new IllegalArgumentException("JSON inválido");
        }
    }

    private static String readString(String s, int[] pos) {
        expect(s, pos, '"');
        StringBuilder sb = new StringBuilder();
        while (true) {
            char c = s.charAt(pos[0]++);
            if (c == '"') {
                return sb.toString();
            }
            if (c != '\\') {
                sb.append(c);
                continue;
            }
            char e = s.charAt(pos[0]++);
            switch (e) {
                case '"', '\\', '/' -> sb.append(e);
                case 'n' -> sb.append('\n');
                case 'r' -> sb.append('\r');
                case 't' -> sb.append('\t');
                case 'b' -> sb.append('\b');
                case 'f' -> sb.append('\f');
                case 'u' -> {
                    sb.append((char) Integer.parseInt(s.substring(pos[0], pos[0] + 4), 16));
                    pos[0] += 4;
                }
                default -> throw new IllegalArgumentException("JSON inválido");
            }
        }
    }
}
