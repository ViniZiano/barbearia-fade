package br.com.fade.barbearia.domain;

/** Enum com representação textual estável usada na API (ex.: "no_show"). */
public interface ValueEnum {
    String value();

    static <E extends Enum<E> & ValueEnum> E parse(Class<E> type, String raw, String message) {
        if (raw != null) {
            for (E constant : type.getEnumConstants()) {
                if (constant.value().equalsIgnoreCase(raw.trim())) {
                    return constant;
                }
            }
        }
        throw new DomainException(message);
    }
}
