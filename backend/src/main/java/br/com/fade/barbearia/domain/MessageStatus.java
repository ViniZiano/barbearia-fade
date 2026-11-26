package br.com.fade.barbearia.domain;

public enum MessageStatus implements ValueEnum {
    QUEUED("queued"),
    SENDING("sending"),
    SENT("sent"),
    FAILED("failed"),
    CANCELLED("cancelled");

    private final String value;

    MessageStatus(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }
}
