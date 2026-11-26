package br.com.fade.barbearia.domain;

public enum LoyaltyKind implements ValueEnum {
    VISIT("visit"),
    REDEMPTION("redemption");

    private final String value;

    LoyaltyKind(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }
}
