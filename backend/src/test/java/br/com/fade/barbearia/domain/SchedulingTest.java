package br.com.fade.barbearia.domain;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class SchedulingTest {
    static final ZoneId ZONE = ZoneId.of("America/Recife"); // UTC-3, sem horário de verão
    // 09:00 locais de 20/11/2026
    static final Instant NOW = Instant.parse("2026-11-20T12:00:00Z");
    static final LocalDate MONDAY = LocalDate.of(2026, 11, 23);

    static Scheduling.Rules rules(int breakStart, int breakEnd, boolean closed) {
        return new Scheduling.Rules(ZONE, 540, 1200, breakStart, breakEnd, closed, 15, 30, 60);
    }

    static Set<Integer> minutes(List<Instant> slots) {
        return slots.stream().map(s -> TimeUtil.minuteOfDay(s, ZONE)).collect(Collectors.toSet());
    }

    @Test
    void firstAndLastSlotRespectOpeningAndClosing() {
        List<Instant> slots = Scheduling.availableSlots(MONDAY, rules(720, 780, false), 40, List.of(), NOW);
        assertEquals(Instant.parse("2026-11-23T12:00:00Z"), slots.get(0)); // 09:00 em Recife
        // 40 min de bloco: o último início possível em passos de 15 min é 19:15 (1155)
        assertEquals(1155, TimeUtil.minuteOfDay(slots.get(slots.size() - 1), ZONE));
    }

    @Test
    void slotsNeverCrossTheBreak() {
        Set<Integer> m = minutes(Scheduling.availableSlots(MONDAY, rules(720, 780, false), 40, List.of(), NOW));
        assertTrue(m.contains(675)); // 11:15-11:55 termina antes do almoço
        assertFalse(m.contains(690)); // 11:30-12:10 invade a pausa
        assertFalse(m.contains(720));
        assertFalse(m.contains(765)); // começa na pausa
        assertTrue(m.contains(780)); // 13:00 já é depois da pausa
    }

    @Test
    void busyIntervalsBlockOverlapsButAllowAdjacentSlots() {
        Instant busyStart = TimeUtil.localInstant(MONDAY, 595, ZONE);
        Instant busyEnd = TimeUtil.localInstant(MONDAY, 645, ZONE);
        Set<Integer> m = minutes(Scheduling.availableSlots(
                MONDAY, rules(720, 780, false), 40, List.of(new Scheduling.Interval(busyStart, busyEnd)), NOW));
        assertTrue(m.contains(555)); // termina exatamente quando a reserva começa
        assertFalse(m.contains(570));
        assertFalse(m.contains(630));
        assertTrue(m.contains(645)); // começa exatamente quando a reserva termina
    }

    @Test
    void minimumNoticeRemovesNearSlotsOnTheSameDay() {
        Instant now = TimeUtil.localInstant(MONDAY, 540, ZONE); // 09:00 do próprio dia
        List<Instant> slots = Scheduling.availableSlots(MONDAY, rules(720, 780, false), 40, List.of(), now);
        assertEquals(570, TimeUtil.minuteOfDay(slots.get(0), ZONE)); // 09:30 (antecedência de 30 min)
    }

    @Test
    void closedDayPastDayAndBeyondHorizonHaveNoSlots() {
        assertTrue(Scheduling.availableSlots(MONDAY, rules(720, 780, true), 40, List.of(), NOW).isEmpty());
        assertTrue(Scheduling.availableSlots(LocalDate.of(2026, 11, 19), rules(720, 780, false), 40, List.of(), NOW)
                .isEmpty());
        assertTrue(Scheduling.availableSlots(LocalDate.of(2027, 2, 1), rules(720, 780, false), 40, List.of(), NOW)
                .isEmpty());
    }

    @Test
    void zeroLengthBreakDoesNotBlockAnything() {
        Set<Integer> m = minutes(Scheduling.availableSlots(MONDAY, rules(720, 720, false), 40, List.of(), NOW));
        assertTrue(m.contains(690)); // 11:30-12:10 seria bloqueado se a "pausa vazia" valesse
        assertTrue(m.contains(720));
    }

    @Test
    void preparationTimeIsPartOfTheBlock() {
        // 35 min de serviço + 5 de preparo = 40; com 60 min de bloco o último início muda
        List<Instant> slots = Scheduling.availableSlots(MONDAY, rules(720, 780, false), 60, List.of(), NOW);
        assertEquals(1140, TimeUtil.minuteOfDay(slots.get(slots.size() - 1), ZONE)); // 19:00
    }

    @Test
    void greedyCountDoesNotSumOverlappingAlternatives() {
        Instant t0 = Instant.parse("2026-11-23T12:00:00Z");
        List<Instant> slots = List.of(
                t0, t0.plusSeconds(15 * 60), t0.plusSeconds(30 * 60), t0.plusSeconds(45 * 60), t0.plusSeconds(60 * 60));
        assertEquals(3, Scheduling.countNonOverlapping(slots, 30)); // 0, 30 e 60
    }

    @Test
    void workingWindowsSplitAroundTheBreak() {
        List<int[]> w = Scheduling.workingWindows(rules(720, 780, false));
        assertEquals(2, w.size());
        assertEquals(540, w.get(0)[0]);
        assertEquals(720, w.get(0)[1]);
        assertEquals(780, w.get(1)[0]);
        assertEquals(1200, w.get(1)[1]);
    }
}
