package br.com.fade.barbearia.domain;

/**
 * Fidelidade por cortes: a cada N visitas elegíveis o cliente resgata um benefício.
 * Pontos só valem a partir da ativação (sem retroativos) e cada reserva pontua uma única vez.
 */
public final class LoyaltyMath {
    private LoyaltyMath() {
    }

    public record Balance(int visits, int redeemed, int available, boolean redeemable) {
    }

    public static Balance balance(int visits, int redemptions, int visitsPerReward) {
        int available = visits - visitsPerReward * redemptions;
        return new Balance(visits, redemptions, available, visitsPerReward > 0 && available >= visitsPerReward);
    }
}
