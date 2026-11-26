package br.com.fade.barbearia.domain;

public enum DepositStatus implements ValueEnum {
    PENDING("pending"),
    PAID("paid"),
    EXPIRED("expired");

    private final String value;

    DepositStatus(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }
}
