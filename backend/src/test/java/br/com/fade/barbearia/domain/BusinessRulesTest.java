package br.com.fade.barbearia.domain;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

class BusinessRulesTest {
    // ---- Comissão ----
    @Test
    void commissionRoundsHalfUpInCents() {
        assertEquals(3000, CommissionMath.estimate(10000, 3000)); // 30%
        assertEquals(333, CommissionMath.estimate(3333, 1000)); // 333,3
        assertEquals(336, CommissionMath.estimate(3355, 1000)); // 335,5 -> 336
        assertEquals(0, CommissionMath.estimate(-500, 3000)); // estorno maior que recebido não gera comissão negativa
    }

    @Test
    void packageCreditValueIsThePriceDividedByCredits() {
        assertEquals(3333, CommissionMath.creditValue(10000, 3));
        assertEquals(1667, CommissionMath.creditValue(10000, 6));
        assertEquals(13, CommissionMath.creditValue(100, 8)); // 12,5 -> 13
        assertEquals(1000, CommissionMath.toBasisPoints(10.0));
        assertEquals(1250, CommissionMath.toBasisPoints(12.5));
    }

    // ---- Fidelidade ----
    @Test
    void loyaltyBalanceDiscountsRedemptions() {
        LoyaltyMath.Balance b = LoyaltyMath.balance(10, 1, 5);
        assertEquals(5, b.available());
        assertTrue(b.redeemable());
        assertFalse(LoyaltyMath.balance(4, 0, 5).redeemable());
        assertFalse(LoyaltyMath.balance(5, 0, 0).redeemable()); // programa desativado
        assertFalse(LoyaltyMath.balance(10, 2, 5).redeemable());
    }

    // ---- Recuperação de clientes ----
    @Test
    void lapsedCustomersAreThoseWithoutVisitForTheGivenDays() {
        LocalDate today = LocalDate.of(2026, 11, 20);
        assertTrue(RetentionMath.isLapsed(LocalDate.of(2026, 10, 1), today, 30));
        assertTrue(RetentionMath.isLapsed(LocalDate.of(2026, 10, 21), today, 30)); // exatamente 30 dias
        assertFalse(RetentionMath.isLapsed(LocalDate.of(2026, 10, 22), today, 30));
        assertEquals(50, RetentionMath.daysSince(LocalDate.of(2026, 10, 1), today));
    }

    @Test
    void whatsappLinkIsPrefilledAndEncoded() {
        String message = RetentionMath.defaultMessage("Lucas Almeida", "Fade", 45);
        assertTrue(message.startsWith("Olá, Lucas!"));
        assertTrue(message.contains("45 dias"));
        String url = RetentionMath.whatsappUrl("81983697754", message);
        assertTrue(url.startsWith("https://wa.me/5581983697754?text="));
        assertFalse(url.contains(" "));
        assertFalse(url.contains("+"));
        assertTrue(url.contains("Ol%C3%A1"));
    }

    @Test
    void frequencyUsesTheAverageIntervalBetweenVisits() {
        RetentionMath.Frequency f = RetentionMath.frequency(List.of(
                LocalDate.of(2026, 10, 31), LocalDate.of(2026, 9, 1), LocalDate.of(2026, 10, 1)));
        assertEquals(3, f.visits());
        assertEquals(LocalDate.of(2026, 10, 31), f.lastVisit());
        assertEquals(30.0, f.averageIntervalDays());
        assertEquals(LocalDate.of(2026, 11, 30), f.expectedNextVisit());

        RetentionMath.Frequency single = RetentionMath.frequency(List.of(LocalDate.of(2026, 10, 1)));
        assertEquals(1, single.visits());
        assertNull(single.averageIntervalDays());
        assertEquals(0, RetentionMath.frequency(List.of()).visits());
    }

    // ---- Estados da reserva ----
    @Test
    void appointmentLifecycleFollowsTheDocumentedStates() {
        AppointmentRules.State confirmed = AppointmentRules.transition(
                "confirm", AppointmentStatus.PENDING, Attendance.NOT_STARTED);
        assertEquals(AppointmentStatus.CONFIRMED, confirmed.status());

        AppointmentRules.State started = AppointmentRules.transition(
                "start", AppointmentStatus.CONFIRMED, Attendance.NOT_STARTED);
        assertEquals(Attendance.IN_PROGRESS, started.attendance());

        AppointmentRules.State done = AppointmentRules.transition(
                "complete", AppointmentStatus.CONFIRMED, Attendance.IN_PROGRESS);
        assertEquals(AppointmentStatus.COMPLETED, done.status());
        assertEquals(Attendance.FINISHED, done.attendance());
    }

    @Test
    void invalidTransitionsAreRejected() {
        assertThrows(DomainException.class,
                () -> AppointmentRules.transition("start", AppointmentStatus.PENDING, Attendance.NOT_STARTED));
        DomainException skip = assertThrows(DomainException.class,
                () -> AppointmentRules.transition("complete", AppointmentStatus.CONFIRMED, Attendance.NOT_STARTED));
        assertEquals("Inicie o atendimento antes de concluir.", skip.getMessage());
        assertThrows(DomainException.class,
                () -> AppointmentRules.transition("start", AppointmentStatus.CONFIRMED, Attendance.IN_PROGRESS));
        assertThrows(DomainException.class,
                () -> AppointmentRules.transition("cancel", AppointmentStatus.COMPLETED, Attendance.FINISHED));
        assertThrows(DomainException.class,
                () -> AppointmentRules.transition("confirm", AppointmentStatus.CANCELLED, Attendance.NOT_STARTED));
        assertThrows(DomainException.class,
                () -> AppointmentRules.transition("explode", AppointmentStatus.PENDING, Attendance.NOT_STARTED));
    }

    @Test
    void cancelAndNoShowAreAllowedFromOpenStates() {
        assertEquals(AppointmentStatus.CANCELLED,
                AppointmentRules.transition("cancel", AppointmentStatus.PENDING, Attendance.NOT_STARTED).status());
        assertEquals(AppointmentStatus.NO_SHOW,
                AppointmentRules.transition("no_show", AppointmentStatus.CONFIRMED, Attendance.NOT_STARTED).status());
        assertTrue(AppointmentRules.canReschedule(AppointmentStatus.CONFIRMED, Attendance.NOT_STARTED));
        assertFalse(AppointmentRules.canReschedule(AppointmentStatus.CONFIRMED, Attendance.IN_PROGRESS));
        assertFalse(AppointmentRules.canReschedule(AppointmentStatus.COMPLETED, Attendance.FINISHED));
    }

    // ---- Telefones ----
    @Test
    void phoneIsNormalizedAndValidated() {
        assertEquals("81983697754", Phones.normalize("+55 (81) 98369-7754"));
        assertEquals("81983697754", Phones.require("(81) 98369-7754"));
        assertEquals("8133334444", Phones.require("(81) 3333-4444")); // fixo
        assertTrue(Phones.isValid("11999990000"));
        DomainException shape = assertThrows(DomainException.class, () -> Phones.require("12345"));
        assertEquals("Informe um telefone brasileiro com DDD.", shape.getMessage());
        DomainException ddd = assertThrows(DomainException.class, () -> Phones.require("(23) 98888-7777"));
        assertEquals("Informe um DDD brasileiro válido.", ddd.getMessage());
    }

    // ---- CSV ----
    @Test
    void csvEscapesQuotesAndBlocksFormulaInjection() {
        assertEquals("\"a;b\"", Csv.cell("a;b"));
        assertEquals("a,b", Csv.cell("a,b")); // vírgula não precisa de aspas com separador ;
        assertEquals("\"diz \"\"oi\"\"\"", Csv.cell("diz \"oi\""));
        assertEquals("'=1+1", Csv.cell("=1+1"));
        assertEquals("'@cmd", Csv.cell("@cmd"));
        assertEquals("-45,00", Csv.cell("-45,00")); // número negativo não é fórmula
        assertEquals("a;b\r\n", Csv.row(List.of("a", "b")));
        assertEquals("-45,50", Csv.cents(-4550));
        assertEquals("0,05", Csv.cents(5));
    }
}
