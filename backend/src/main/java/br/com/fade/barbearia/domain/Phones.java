package br.com.fade.barbearia.domain;

import java.util.Set;
import java.util.regex.Pattern;

/** Telefones brasileiros: normalização (somente dígitos, sem +55) e validação de DDD. */
public final class Phones {
    private static final Pattern SHAPE = Pattern.compile("^[1-9]{2}(?:9\\d{8}|[2-5]\\d{7})$");
    private static final Set<Integer> VALID_DDD = Set.of(
            11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35,
            37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64,
            65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88,
            89, 91, 92, 93, 94, 95, 96, 97, 98, 99);

    private Phones() {
    }

    public static String normalize(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.replaceAll("\\D", "").replaceFirst("^55(?=\\d{10,11}$)", "");
    }

    public static boolean isValid(String normalized) {
        return SHAPE.matcher(normalized).matches()
                && VALID_DDD.contains(Integer.parseInt(normalized.substring(0, 2)));
    }

    /** Normaliza e valida; lança 400 quando não for um telefone brasileiro com DDD válido. */
    public static String require(String raw) {
        String digits = normalize(raw);
        if (!SHAPE.matcher(digits).matches()) {
            throw new DomainException("Informe um telefone brasileiro com DDD.");
        }
        if (!VALID_DDD.contains(Integer.parseInt(digits.substring(0, 2)))) {
            throw new DomainException("Informe um DDD brasileiro válido.");
        }
        return digits;
    }
}
