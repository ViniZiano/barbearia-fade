package br.com.fade.barbearia.domain;

public enum BookingSource implements ValueEnum {
    PUBLIC("public"),
    MANUAL("manual"),
    WHATSAPP("whatsapp"),
    PHONE("phone"),
    WALKIN("walkin");

    private final String value;

    BookingSource(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }

    public static BookingSource fromValue(String raw) {
        if (raw == null || raw.isBlank()) {
            return PUBLIC;
        }
        return ValueEnum.parse(BookingSource.class, raw, "Origem da reserva inválida.");
    }
}
