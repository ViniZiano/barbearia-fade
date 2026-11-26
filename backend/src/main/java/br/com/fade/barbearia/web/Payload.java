package br.com.fade.barbearia.web;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Phones;
import br.com.fade.barbearia.domain.TimeUtil;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Leitura validada do corpo JSON (equivale aos schemas Zod do site). Qualquer campo ausente,
 * de tipo errado ou fora dos limites lança {@link DomainException} 400 com mensagem em português.
 * Um payload vazio ({@link #empty()}) representa "nenhum campo informado".
 */
public final class Payload {
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final Payload EMPTY = new Payload(null);

    private final JsonNode node;

    private Payload(JsonNode node) {
        this.node = node;
    }

    public static Payload empty() {
        return EMPTY;
    }

    /** Interpreta um corpo JSON que deve ser um objeto. */
    public static Payload parse(ObjectMapper mapper, String raw) {
        if (raw == null || raw.isBlank()) {
            throw new DomainException("Requisição inválida.");
        }
        try {
            JsonNode root = mapper.readTree(raw);
            if (root == null || !root.isObject()) {
                throw new DomainException("Requisição inválida.");
            }
            return new Payload(root);
        } catch (JsonProcessingException e) {
            throw new DomainException("Requisição inválida.");
        }
    }

    public static Payload of(JsonNode node) {
        return node == null || node.isNull() || node.isMissingNode() ? EMPTY : new Payload(node);
    }

    public JsonNode raw() {
        return node;
    }

    // ---- presença ----

    private JsonNode field(String name) {
        if (node == null || !node.isObject()) {
            return null;
        }
        JsonNode value = node.get(name);
        return value == null || value.isNull() ? null : value;
    }

    public boolean has(String name) {
        return field(name) != null;
    }

    private static DomainException invalid(String name) {
        return new DomainException("Revise o campo \"" + name + "\".");
    }

    // ---- texto ----

    /** Texto obrigatório e não vazio (identificadores, tokens). */
    public String str(String name) {
        JsonNode v = field(name);
        if (v == null || !v.isTextual() || v.asText().isBlank()) {
            throw invalid(name);
        }
        return v.asText();
    }

    /** Texto obrigatório, aparado, com {@code min..max} caracteres. */
    public String str(String name, int min, int max) {
        JsonNode v = field(name);
        if (v == null || !v.isTextual()) {
            throw invalid(name);
        }
        String text = v.asText().trim();
        if (text.length() < min || text.length() > max) {
            throw invalid(name);
        }
        return text;
    }

    /** Texto opcional (ausente → {@code def}); sem aparar; no máximo {@code max} caracteres. */
    public String text(String name, int max, String def) {
        JsonNode v = field(name);
        if (v == null) {
            return def;
        }
        if (!v.isTextual() || v.asText().length() > max) {
            throw invalid(name);
        }
        return v.asText();
    }

    /** Texto opcional: {@code null} se ausente ou vazio; aparado. */
    public String optional(String name, int max) {
        JsonNode v = field(name);
        if (v == null) {
            return null;
        }
        if (!v.isTextual() || v.asText().length() > max) {
            throw invalid(name);
        }
        String text = v.asText().trim();
        return text.isEmpty() ? null : text;
    }

    public String phone(String name) {
        JsonNode v = field(name);
        if (v == null || !v.isTextual()) {
            throw new DomainException("Informe um telefone brasileiro com DDD.");
        }
        return Phones.require(v.asText());
    }

    /** E-mail opcional: {@code null} se ausente ou vazio; valida o formato. */
    public String email(String name) {
        JsonNode v = field(name);
        if (v == null) {
            return null;
        }
        if (!v.isTextual()) {
            throw invalid(name);
        }
        String text = v.asText().trim();
        if (text.isEmpty()) {
            return null;
        }
        if (text.length() > 200 || !EMAIL.matcher(text).matches()) {
            throw new DomainException("Informe um e-mail válido.");
        }
        return text;
    }

    // ---- números e booleanos ----

    /** Inteiro obrigatório entre {@code min} e {@code max} (rejeita texto e decimais). */
    public int integer(String name, int min, int max) {
        JsonNode v = field(name);
        if (v == null) {
            throw invalid(name);
        }
        return checkedInt(name, v, min, max);
    }

    /** Inteiro opcional; {@code null} se ausente. */
    public Integer optionalInt(String name, int min, int max) {
        JsonNode v = field(name);
        return v == null ? null : checkedInt(name, v, min, max);
    }

    public int integer(String name, int min, int max, int def) {
        JsonNode v = field(name);
        return v == null ? def : checkedInt(name, v, min, max);
    }

    private static int checkedInt(String name, JsonNode v, int min, int max) {
        if (!v.isIntegralNumber() || !v.canConvertToInt()) {
            throw invalid(name);
        }
        int value = v.asInt();
        if (value < min || value > max) {
            throw invalid(name);
        }
        return value;
    }

    /** Número (inteiro ou decimal) entre {@code min} e {@code max}. */
    public double decimal(String name, double min, double max) {
        JsonNode v = field(name);
        if (v == null || !v.isNumber()) {
            throw invalid(name);
        }
        double value = v.asDouble();
        if (value < min || value > max) {
            throw invalid(name);
        }
        return value;
    }

    public boolean bool(String name) {
        JsonNode v = field(name);
        if (v == null || !v.isBoolean()) {
            throw invalid(name);
        }
        return v.asBoolean();
    }

    public boolean bool(String name, boolean def) {
        JsonNode v = field(name);
        if (v == null) {
            return def;
        }
        if (!v.isBoolean()) {
            throw invalid(name);
        }
        return v.asBoolean();
    }

    // ---- datas ----

    /** Data e hora ISO 8601 com fuso (ex.: {@code 2026-11-21T13:00:00.000Z}). */
    public Instant instant(String name) {
        JsonNode v = field(name);
        if (v == null || !v.isTextual()) {
            throw invalid(name);
        }
        try {
            return OffsetDateTime.parse(v.asText()).toInstant();
        } catch (DateTimeParseException e) {
            throw invalid(name);
        }
    }

    /** Data {@code AAAA-MM-DD}. */
    public LocalDate date(String name) {
        JsonNode v = field(name);
        if (v == null || !v.isTextual()) {
            throw invalid(name);
        }
        return TimeUtil.parseDate(v.asText());
    }

    // ---- enums, listas e objetos ----

    /** Converte com um parser do tipo {@code Enum.fromValue}; o parser lança a mensagem adequada. */
    public <E> E enumValue(String name, Function<String, E> parser) {
        JsonNode v = field(name);
        if (v == null || !v.isTextual()) {
            throw invalid(name);
        }
        return parser.apply(v.asText());
    }

    /** Lista de textos sem repetições, com {@code min..max} itens. */
    public List<String> strings(String name, int min, int max) {
        JsonNode v = field(name);
        if (v == null || !v.isArray() || v.size() < min || v.size() > max) {
            throw invalid(name);
        }
        List<String> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (JsonNode item : v) {
            if (!item.isTextual() || item.asText().isBlank() || !seen.add(item.asText())) {
                throw invalid(name);
            }
            out.add(item.asText());
        }
        return out;
    }

    /** Lista de inteiros (ex.: dias da semana) dentro de {@code min..max}, sem repetições. */
    public List<Integer> integers(String name, int itemMin, int itemMax, int maxItems) {
        JsonNode v = field(name);
        if (v == null || !v.isArray() || v.size() > maxItems) {
            throw invalid(name);
        }
        List<Integer> out = new ArrayList<>();
        for (JsonNode item : v) {
            int value = checkedInt(name, item, itemMin, itemMax);
            if (out.contains(value)) {
                throw invalid(name);
            }
            out.add(value);
        }
        return out;
    }

    public List<Payload> objects(String name, int min, int max) {
        JsonNode v = field(name);
        if (v == null || !v.isArray() || v.size() < min || v.size() > max) {
            throw invalid(name);
        }
        List<Payload> out = new ArrayList<>();
        for (JsonNode item : v) {
            if (!item.isObject()) {
                throw invalid(name);
            }
            out.add(new Payload(item));
        }
        return out;
    }

    /** Objeto aninhado; ausente → payload vazio. */
    public Payload object(String name) {
        JsonNode v = field(name);
        if (v == null) {
            return EMPTY;
        }
        if (!v.isObject()) {
            throw invalid(name);
        }
        return new Payload(v);
    }
}
