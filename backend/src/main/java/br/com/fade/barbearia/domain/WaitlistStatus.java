package br.com.fade.barbearia.domain;

public enum WaitlistStatus implements ValueEnum {
    WAITING("waiting"),
    CONTACTED("contacted"),
    BOOKED("booked");

    private final String value;

    WaitlistStatus(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }
}
