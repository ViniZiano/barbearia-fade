package br.com.fade.barbearia.domain;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

class CapacityCalculatorTest {
    static final LocalDate DAY = SchedulingTest.MONDAY;
    static final Scheduling.Rules RULES = SchedulingTest.rules(720, 780, false);

    static Instant at(int minute) {
        return TimeUtil.localInstant(DAY, minute, SchedulingTest.ZONE);
    }

    @Test
    void countsWorkingBookedBlockedAndFreeMinutes() {
        List<CapacityCalculator.Occupancy> rows = List.of(
                new CapacityCalculator.Occupancy(at(600), at(640), true), // 40 min de reserva
                new CapacityCalculator.Occupancy(at(840), at(900), false)); // 60 min bloqueados
        CapacityCalculator.Capacity c =
                CapacityCalculator.compute(DAY, RULES, rows, SchedulingTest.NOW, 12, "Corte masculino");
        assertEquals(600, c.workingMinutes()); // 09-12 e 13-20
        assertEquals(40, c.bookedMinutes());
        assertEquals(60, c.blockedMinutes());
        assertEquals(500, c.freeMinutes());
        assertEquals(7, c.occupation()); // 40 / (600 - 60)
        assertEquals(12, c.freeSlots());
        assertEquals("Corte masculino", c.serviceName());
    }

    @Test
    void onlyTheTimeInsideWorkingWindowsCounts() {
        // 11:45-12:30 atravessa o almoço: só 15 min são de expediente
        List<CapacityCalculator.Occupancy> rows = List.of(new CapacityCalculator.Occupancy(at(705), at(750), true));
        CapacityCalculator.Capacity c = CapacityCalculator.compute(DAY, RULES, rows, SchedulingTest.NOW, 0, "");
        assertEquals(15, c.bookedMinutes());
        assertEquals(585, c.freeMinutes());
    }

    @Test
    void closedDayIsEmpty() {
        CapacityCalculator.Capacity c = CapacityCalculator.compute(
                DAY, SchedulingTest.rules(720, 780, true), List.of(), SchedulingTest.NOW, 0, "");
        assertEquals(0, c.workingMinutes());
        assertEquals(0, c.occupation());
    }

    @Test
    void teamSumsAndRecomputesOccupation() {
        CapacityCalculator.Capacity a = new CapacityCalculator.Capacity(600, 300, 0, 300, 5, "Corte", 50);
        CapacityCalculator.Capacity b = new CapacityCalculator.Capacity(600, 0, 0, 600, 10, "", 0);
        CapacityCalculator.Capacity team = CapacityCalculator.team(List.of(a, b));
        assertEquals(1200, team.workingMinutes());
        assertEquals(15, team.freeSlots());
        assertEquals(25, team.occupation());
        assertEquals("Corte", team.serviceName());
    }
}
