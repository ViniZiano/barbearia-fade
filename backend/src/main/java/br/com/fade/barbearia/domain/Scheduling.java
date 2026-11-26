package br.com.fade.barbearia.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

/**
 * Cálculo de horários livres. Não depende de banco nem de framework: recebe o expediente
 * do dia e os intervalos ocupados (reservas + bloqueios) e devolve os inícios possíveis.
 */
public final class Scheduling {
    private Scheduling() {
    }

    /**
     * Regras do dia para um profissional. Horários em minutos desde 00:00.
     * Uma pausa só existe quando {@code breakEnd > breakStart}.
     */
    public record Rules(
            ZoneId zone,
            int opening,
            int closing,
            int breakStart,
            int breakEnd,
            boolean closed,
            int slotStep,
            int minNoticeMinutes,
            int horizonDays) {

        public boolean hasBreak() {
            return breakEnd > breakStart;
        }
    }

    public record Interval(Instant start, Instant end) {
        public boolean overlaps(Instant otherStart, Instant otherEnd) {
            return start.isBefore(otherEnd) && end.isAfter(otherStart);
        }
    }

    /**
     * @param blockMinutes duração total dos serviços + preparo (o preparo também ocupa a agenda)
     * @param busy         intervalos já ocupados no dia (o final é exclusivo: horários adjacentes são válidos)
     */
    public static List<Instant> availableSlots(
            LocalDate date, Rules rules, int blockMinutes, List<Interval> busy, Instant now) {
        LocalDate today = TimeUtil.dayKey(now, rules.zone());
        if (date.isBefore(today) || date.isAfter(today.plusDays(rules.horizonDays())) || rules.closed()) {
            return List.of();
        }
        Instant earliest = now.plusSeconds(rules.minNoticeMinutes() * 60L);
        List<Instant> slots = new ArrayList<>();
        for (int m = rules.opening(); m + blockMinutes <= rules.closing(); m += rules.slotStep()) {
            if (rules.hasBreak() && m < rules.breakEnd() && m + blockMinutes > rules.breakStart()) {
                continue;
            }
            Instant start = TimeUtil.localInstant(date, m, rules.zone());
            Instant end = start.plusSeconds(blockMinutes * 60L);
            if (start.isBefore(earliest)) {
                continue;
            }
            boolean free = busy.stream().noneMatch(b -> b.overlaps(start, end));
            if (free) {
                slots.add(start);
            }
        }
        return slots;
    }

    /** Janelas de trabalho do dia, já descontada a pausa (0, 1 ou 2 intervalos em minutos). */
    public static List<int[]> workingWindows(Rules rules) {
        int firstEnd = Math.min(rules.closing(), Math.max(rules.opening(), rules.breakStart()));
        int secondStart = Math.max(rules.opening(), Math.min(rules.closing(), rules.breakEnd()));
        List<int[]> windows = new ArrayList<>();
        if (firstEnd > rules.opening()) {
            windows.add(new int[] {rules.opening(), firstEnd});
        }
        if (rules.closing() > secondStart) {
            windows.add(new int[] {secondStart, rules.closing()});
        }
        return windows;
    }

    /**
     * Quantos atendimentos de {@code blockMinutes} cabem sem sobreposição, escolhendo
     * os horários de forma gulosa (não soma alternativas sobrepostas).
     */
    public static int countNonOverlapping(List<Instant> slots, int blockMinutes) {
        int count = 0;
        Instant next = Instant.MIN;
        for (Instant slot : slots) {
            if (!slot.isBefore(next)) {
                count++;
                next = slot.plusSeconds(blockMinutes * 60L);
            }
        }
        return count;
    }
}
