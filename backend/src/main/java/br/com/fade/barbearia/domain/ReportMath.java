package br.com.fade.barbearia.domain;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Agregações dos relatórios (sem banco): serviços mais realizados, desempenho por profissional,
 * despesas por categoria e série diária. Valores em centavos inteiros.
 */
public final class ReportMath {
    private ReportMath() {
    }

    /** Um item contratado em um atendimento concluído (preço do contrato, antes de descontos). */
    public record SoldItem(String serviceId, String name, String category, int price) {
    }

    public record TopService(String serviceId, String name, String category, int count, long revenue) {
    }

    /** Mais realizados primeiro; empate por faturamento e depois por nome. */
    public static List<TopService> topServices(List<SoldItem> items, int limit) {
        Map<String, long[]> totals = new LinkedHashMap<>();
        Map<String, SoldItem> first = new LinkedHashMap<>();
        for (SoldItem item : items) {
            long[] t = totals.computeIfAbsent(item.serviceId(), k -> new long[2]);
            t[0]++;
            t[1] += item.price();
            first.putIfAbsent(item.serviceId(), item);
        }
        List<TopService> out = new ArrayList<>();
        for (Map.Entry<String, long[]> e : totals.entrySet()) {
            SoldItem i = first.get(e.getKey());
            out.add(new TopService(e.getKey(), i.name(), i.category(), (int) e.getValue()[0], e.getValue()[1]));
        }
        out.sort(Comparator.comparingInt(TopService::count).reversed()
                .thenComparing(Comparator.comparingLong(TopService::revenue).reversed())
                .thenComparing(TopService::name));
        return out.size() > limit ? new ArrayList<>(out.subList(0, limit)) : out;
    }

    /**
     * Atendimento concluído de um profissional.
     *
     * @param netReceived recebido − estornado em dinheiro/Pix/cartão (nunca negativo)
     * @param packageValue valor dos créditos de pacote usados nesse atendimento
     */
    public record Completed(String professionalId, int cuts, long netReceived, long packageValue, int basisPoints) {
    }

    public record ProfessionalPerformance(
            String professionalId, int completed, int cuts, long received, long commission, long averageTicket) {
    }

    /** Desempenho por profissional: atendimentos, cortes, valor recebido, comissão estimada e ticket médio. */
    public static List<ProfessionalPerformance> byProfessional(List<Completed> rows) {
        Map<String, long[]> totals = new LinkedHashMap<>();
        for (Completed c : rows) {
            long base = c.netReceived() + c.packageValue();
            long[] t = totals.computeIfAbsent(c.professionalId(), k -> new long[4]);
            t[0]++;
            t[1] += c.cuts();
            t[2] += base;
            t[3] += CommissionMath.estimate(base, c.basisPoints());
        }
        List<ProfessionalPerformance> out = new ArrayList<>();
        for (Map.Entry<String, long[]> e : totals.entrySet()) {
            long[] t = e.getValue();
            out.add(new ProfessionalPerformance(
                    e.getKey(), (int) t[0], (int) t[1], t[2], t[3], t[0] == 0 ? 0 : Math.round((double) t[2] / t[0])));
        }
        out.sort(Comparator.comparingLong(ProfessionalPerformance::received).reversed()
                .thenComparing(ProfessionalPerformance::professionalId));
        return out;
    }

    public record CategoryAmount(String category, long amount) {
    }

    /** Soma por categoria, da maior para a menor. */
    public static List<CategoryAmount> byCategory(List<CategoryAmount> rows) {
        Map<String, Long> totals = new LinkedHashMap<>();
        for (CategoryAmount r : rows) {
            totals.merge(r.category(), r.amount(), Long::sum);
        }
        List<CategoryAmount> out = new ArrayList<>();
        totals.forEach((k, v) -> out.add(new CategoryAmount(k, v)));
        out.sort(Comparator.comparingLong(CategoryAmount::amount).reversed().thenComparing(CategoryAmount::category));
        return out;
    }

    public record DayPoint(LocalDate date, long received, long returned, int completed) {
    }

    /** Um ponto por dia de {@code from} a {@code to} (no máximo 366), inclusive dias sem movimento. */
    public static List<DayPoint> dailySeries(
            LocalDate from,
            LocalDate to,
            Map<LocalDate, Long> received,
            Map<LocalDate, Long> returned,
            Map<LocalDate, Integer> completed) {
        List<DayPoint> out = new ArrayList<>();
        for (LocalDate day = from; !day.isAfter(to) && out.size() < 366; day = day.plusDays(1)) {
            out.add(new DayPoint(
                    day, received.getOrDefault(day, 0L), returned.getOrDefault(day, 0L), completed.getOrDefault(day, 0)));
        }
        return out;
    }
}
