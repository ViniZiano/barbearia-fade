package br.com.fade.barbearia.domain;

public enum ContactChannel implements ValueEnum {
    WHATSAPP("whatsapp"),
    PHONE("phone"),
    EMAIL("email");

    private final String value;

    ContactChannel(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }

    public static ContactChannel fromValue(String raw) {
        return ValueEnum.parse(ContactChannel.class, raw, "Canal de contato inválido.");
    }
}
