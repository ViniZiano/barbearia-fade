package br.com.fade.barbearia.domain;

public enum MessageChannel implements ValueEnum {
    EMAIL("email"),
    WHATSAPP("whatsapp");

    private final String value;

    MessageChannel(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }

    public static MessageChannel fromValue(String raw) {
        return ValueEnum.parse(MessageChannel.class, raw, "Canal inválido.");
    }
}
