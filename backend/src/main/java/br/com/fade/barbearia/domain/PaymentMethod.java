package br.com.fade.barbearia.domain;

public enum PaymentMethod implements ValueEnum {
    PIX("pix"),
    CASH("cash"),
    DEBIT("debit"),
    CREDIT("credit"),
    OTHER("other");

    private final String value;

    PaymentMethod(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }

    public static PaymentMethod fromValue(String raw) {
        return ValueEnum.parse(PaymentMethod.class, raw, "Forma de pagamento inválida.");
    }
}
