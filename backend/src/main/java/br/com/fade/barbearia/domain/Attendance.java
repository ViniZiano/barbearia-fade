package br.com.fade.barbearia.domain;

public enum Attendance implements ValueEnum {
    NOT_STARTED("not_started"),
    IN_PROGRESS("in_progress"),
    FINISHED("finished");

    private final String value;

    Attendance(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }
}
