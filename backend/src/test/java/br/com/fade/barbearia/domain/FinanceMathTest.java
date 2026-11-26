package br.com.fade.barbearia.domain;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

class FinanceMathTest {
    static final Instant NOON = Instant.parse("2026-11-10T15:00:00Z"); // 12:00 em Recife
    static final LocalDate DAY = LocalDate.of(2026, 11, 10);

    @Test
    void metricsFollowTheDocumentedFormulas() {
        List<FinanceMath.PaymentLine> payments = List.of(
                new FinanceMath.PaymentLine("p1", "A", 4500, PaymentMethod.PIX, NOON),
                new FinanceMath.PaymentLine("p2", "B", 7500, PaymentMethod.CASH, NOON),
                new FinanceMath.PaymentLine("p3", null, 20000, PaymentMethod.PIX, NOON)); // venda de pacote
        List<FinanceMath.RefundLine> refunds =
                List.of(new FinanceMath.RefundLine("r1", "p2", 2500, NOON, PaymentMethod.CASH));
        List<FinanceMath.ExpenseLine> expenses = List.of(new FinanceMath.ExpenseLine(DAY, 6800, PaymentMethod.PIX));
        List<FinanceMath.AppointmentLine> appointments = List.of(
                new FinanceMath.AppointmentLine(NOON, AppointmentStatus.COMPLETED, 4500, 0, 4500, 1),
                new FinanceMath.AppointmentLine(NOON, AppointmentStatus.COMPLETED, 7500, 500, 5000, 1),
                new FinanceMath.AppointmentLine(NOON, AppointmentStatus.CANCELLED, 3500, 0, 0, 0),
                new FinanceMath.AppointmentLine(NOON, AppointmentStatus.CONFIRMED, 5000, 0, 0, 0));

        FinanceMath.Metrics m = FinanceMath.metrics(
                payments, refunds, expenses, appointments, DAY, DAY, SchedulingTest.ZONE);

        assertEquals(32000, m.received());
        assertEquals(2500, m.returned());
        assertEquals(29500, m.net());
        assertEquals(6800, m.expenses());
        assertEquals(22700, m.result());
        assertEquals(4750, m.ticket()); // (4500 + 7500 - 2500) / 2 reservas; o pacote não entra
        assertEquals(7000, m.pending()); // B: 7500-500-5000 = 2000; D: 5000; cancelada não conta
        assertEquals(4, m.bookings());
        assertEquals(2, m.completed());
        assertEquals(1, m.cancelled());
        assertEquals(0, m.noShows());
        assertEquals(2, m.cuts());
        assertEquals(500, m.discounts());
    }

    @Test
    void movementsOutsideThePeriodAreIgnoredAndNoPaymentsMeansZeroTicket() {
        LocalDate other = DAY.plusDays(1);
        FinanceMath.Metrics m = FinanceMath.metrics(
                List.of(new FinanceMath.PaymentLine("p1", "A", 4500, PaymentMethod.PIX, NOON)),
                List.of(),
                List.of(),
                List.of(),
                other,
                other,
                SchedulingTest.ZONE);
        assertEquals(0, m.received());
        assertEquals(0, m.ticket());
    }

    @Test
    void localDayDecidesThePeriodNotUtc() {
        // 01:30Z do dia 11 ainda é 22:30 do dia 10 em Recife
        Instant lateNight = Instant.parse("2026-11-11T01:30:00Z");
        FinanceMath.Metrics m = FinanceMath.metrics(
                List.of(new FinanceMath.PaymentLine("p1", "A", 3000, PaymentMethod.PIX, lateNight)),
                List.of(), List.of(), List.of(), DAY, DAY, SchedulingTest.ZONE);
        assertEquals(3000, m.received());
    }

    @Test
    void cashSummaryAndExpectedCash() {
        List<FinanceMath.PaymentLine> payments = List.of(
                new FinanceMath.PaymentLine("p1", "A", 4500, PaymentMethod.PIX, NOON),
                new FinanceMath.PaymentLine("p2", "B", 7500, PaymentMethod.CASH, NOON));
        List<FinanceMath.RefundLine> refunds =
                List.of(new FinanceMath.RefundLine("r1", "p2", 2500, NOON, PaymentMethod.CASH));
        List<FinanceMath.ExpenseLine> expenses = List.of(
                new FinanceMath.ExpenseLine(DAY, 1000, PaymentMethod.CASH),
                new FinanceMath.ExpenseLine(DAY, 500, PaymentMethod.PIX));

        FinanceMath.CashSummary s = FinanceMath.cashSummary(payments, refunds, expenses);

        assertEquals(12000, s.received());
        assertEquals(7500, s.cashIn());
        assertEquals(2500, s.cashRefunds());
        assertEquals(1000, s.cashExpenses());
        assertEquals(4500L, (long) s.methods().get("pix"));
        assertEquals(7500L, (long) s.methods().get("cash"));
        assertEquals(0L, (long) s.methods().get("credit"));
        // abertura 100,00 + 75,00 - 25,00 - 10,00 - sangria 20,00 = 120,00
        assertEquals(12000, FinanceMath.expectedCash(10000, s.cashIn(), s.cashRefunds(), s.cashExpenses(), 2000));
    }

    @Test
    void depositIsRoundedUpAndCappedByTheOutstandingBalance() {
        assertEquals(2250, FinanceMath.depositAmount(7500, 0, 0, 30));
        assertEquals(1500, FinanceMath.depositAmount(7500, 0, 6000, 30)); // limitado ao saldo
        assertEquals(1486, FinanceMath.depositAmount(4501, 0, 0, 33)); // 1485,33 sobe para 1486
        assertEquals(0, FinanceMath.depositAmount(4500, 0, 4500, 30));
        assertEquals(1575, FinanceMath.depositAmount(7500, 2250, 0, 30)); // percentual sobre o valor com desconto
    }

    @Test
    void pendingBalanceNeverGoesNegative() {
        assertEquals(2000, FinanceMath.pendingBalance(7500, 500, 5000));
        assertEquals(0, FinanceMath.pendingBalance(4500, 0, 5000));
        assertEquals(-500, FinanceMath.remaining(4500, 0, 5000));
    }
}
