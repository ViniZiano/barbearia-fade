package br.com.fade.barbearia.domain;

public enum AppointmentStatus implements ValueEnum {
    PENDING("pending"),
    CONFIRMED("confirmed"),
    COMPLETED("completed"),
    CANCELLED("cancelled"),
    NO_SHOW("no_show");

    private final String value;

    AppointmentStatus(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }

    public static AppointmentStatus fromValue(String raw) {
        return ValueEnum.parse(AppointmentStatus.class, raw, "Situação inválida.");
    }

    /** Reserva ainda ocupa a agenda (pendente ou confirmada). */
    public boolean isOpen() {
        return this == PENDING || this == CONFIRMED;
    }

    /** Cancelada ou falta: libera o horário e não gera saldo pendente. */
    public boolean isVoided() {
        return this == CANCELLED || this == NO_SHOW;
    }
}
