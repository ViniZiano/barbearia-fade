package br.com.fade.barbearia.web;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Montagem das respostas JSON no mesmo formato do site (chaves em snake_case nas linhas de banco,
 * camelCase nos objetos de configuração e de relatório). Mantém a ordem e aceita {@code null}.
 */
public final class Rows {
    private static final DateTimeFormatter ISO_MILLIS =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC);

    private Rows() {
    }

    /** {@code Rows.of("id", 1, "name", "x")}: pares chave/valor em ordem. */
    public static Map<String, Object> of(Object... keyValues) {
        if (keyValues.length % 2 != 0) {
            throw new IllegalArgumentException("Pares chave/valor incompletos.");
        }
        Map<String, Object> row = new LinkedHashMap<>();
        for (int i = 0; i < keyValues.length; i += 2) {
            row.put((String) keyValues[i], keyValues[i + 1]);
        }
        return row;
    }

    public static Map<String, Object> ok() {
        return of("ok", true);
    }

    /** Instante em ISO 8601 UTC com milissegundos (igual ao {@code toISOString()} do JavaScript). */
    public static String iso(Instant instant) {
        return instant == null ? null : ISO_MILLIS.format(instant);
    }

    public static String date(LocalDate date) {
        return date == null ? null : date.toString();
    }
}
