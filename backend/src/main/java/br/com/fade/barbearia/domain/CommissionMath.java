package br.com.fade.barbearia.domain;

/** Comissão estimada: (recebido líquido + valor proporcional de pacotes) × percentual da reserva. */
public final class CommissionMath {
    private CommissionMath() {
    }

    /** @param basisPoints percentual em pontos-base (10,00% = 1000). */
    public static long estimate(long netReceivedPlusPackages, int basisPoints) {
        long base = Math.max(0, netReceivedPlusPackages);
        return (base * basisPoints + 5000) / 10000;
    }

    /** Valor de um crédito de pacote: preço ÷ créditos, arredondado para o centavo mais próximo. */
    public static int creditValue(int packagePrice, int credits) {
        return (int) (((long) packagePrice * 2 + credits) / (2L * credits));
    }

    public static int toBasisPoints(double percent) {
        return (int) Math.round(percent * 100);
    }
}
