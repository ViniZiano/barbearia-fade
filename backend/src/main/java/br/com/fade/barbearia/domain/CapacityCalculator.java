package br.com.fade.barbearia.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;

/** Capacidade do dia: minutos úteis, reservados, bloqueados, livres, encaixes e ocupação. */
public final class CapacityCalculator {
    private CapacityCalculator() {
    }

    public record Occupancy(Instant start, Instant end, boolean appointment) {
    }

    public record Capacity(
            int workingMinutes,
            int bookedMinutes,
            int blockedMinutes,
            int freeMinutes,
            int freeSlots,
            String serviceName,
            int occupation) {

        public static Capacity empty() {
            return new Capacity(0, 0, 0, 0, 0, "", 0);
        }
    }

    public static Capacity compute(
            LocalDate date,
            Scheduling.Rules rules,
            List<Occupancy> rows,
            Instant now,
            int freeSlots,
            String serviceName) {
        if (rules.closed()) {
            return Capacity.empty();
        }
        List<long[]> windows = Scheduling.workingWindows(rules).stream()
                .map(w -> new long[] {
                    TimeUtil.localInstant(date, w[0], rules.zone()).toEpochMilli(),
                    TimeUtil.localInstant(date, w[1], rules.zone()).toEpochMilli()
                })
                .toList();

        double working = 0;
        for (long[] w : windows) {
            working += (w[1] - w[0]) / 60000.0;
        }
        double booked = 0;
        double blocked = 0;
        for (Occupancy row : rows) {
            double minutes = intersection(windows, row.start().toEpochMilli(), row.end().toEpochMilli());
            if (row.appointment()) {
                booked += minutes;
            } else {
                blocked += minutes;
            }
        }

        long earliest = now.toEpochMilli() + rules.minNoticeMinutes() * 60000L;
        List<Occupancy> sorted = rows.stream().sorted(Comparator.comparing(Occupancy::start)).toList();
        double free = 0;
        for (long[] w : windows) {
            long cursor = Math.max(w[0], earliest);
            for (Occupancy row : sorted) {
                long from = row.start().toEpochMilli();
                long to = row.end().toEpochMilli();
                if (to <= cursor || from >= w[1]) {
                    continue;
                }
                free += Math.max(0, Math.min(from, w[1]) - cursor) / 60000.0;
                cursor = Math.max(cursor, to);
            }
            free += Math.max(0, w[1] - cursor) / 60000.0;
        }

        int workingMinutes = (int) working;
        int occupation = workingMinutes == 0
                ? 0
                : (int) Math.round(booked / Math.max(1, working - blocked) * 100);
        return new Capacity(
                workingMinutes, (int) booked, (int) blocked, (int) Math.floor(free), freeSlots, serviceName, occupation);
    }

    /** Soma o tempo de {@code [start,end)} que cai dentro das janelas de trabalho, em minutos. */
    private static double intersection(List<long[]> windows, long start, long end) {
        double total = 0;
        for (long[] w : windows) {
            total += Math.max(0, Math.min(end, w[1]) - Math.max(start, w[0])) / 60000.0;
        }
        return total;
    }

    /** Soma as capacidades de vários profissionais (equipe). */
    public static Capacity team(List<Capacity> each) {
        int working = 0;
        int booked = 0;
        int blocked = 0;
        int free = 0;
        int slots = 0;
        String name = "";
        for (Capacity c : each) {
            working += c.workingMinutes();
            booked += c.bookedMinutes();
            blocked += c.blockedMinutes();
            free += c.freeMinutes();
            slots += c.freeSlots();
            if (!c.serviceName().isEmpty()) {
                name = c.serviceName();
            }
        }
        int occupation = working == 0
                ? 0
                : (int) Math.round((double) booked / Math.max(1, working - blocked) * 100);
        return new Capacity(working, booked, blocked, free, slots, name, occupation);
    }
}
