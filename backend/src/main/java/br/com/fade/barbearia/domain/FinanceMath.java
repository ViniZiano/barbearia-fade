package br.com.fade.barbearia.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Fórmulas financeiras em centavos inteiros (nunca ponto flutuante).
 *
 * <ul>
 *   <li>Receita líquida = recebimentos brutos − estornos (cada um na sua própria data).</li>
 *   <li>Resultado operacional = receita líquida − despesas (não é lucro contábil).</li>
 *   <li>Ticket = receita líquida das reservas que receberam pagamento no período ÷ número dessas reservas.</li>
 *   <li>Pendente por reserva = máx(0, total − desconto − pago), exceto cancelada/falta.</li>
 * </ul>
 */
public final class FinanceMath {
    private FinanceMath() {
    }

    public record PaymentLine(String id, String appointmentId, int amount, PaymentMethod method, Instant receivedAt) {
    }

    /** {@code method} é a forma do pagamento original (usada no caixa em dinheiro). */
    public record RefundLine(String id, String paymentId, int amount, Instant createdAt, PaymentMethod method) {
    }

    public record ExpenseLine(LocalDate date, int amount, PaymentMethod method) {
    }

    public record AppointmentLine(
            Instant startAt, AppointmentStatus status, int total, int discount, int paid, int cuts) {
    }

    public record Metrics(
            long received,
            long returned,
            long net,
            long expenses,
            long result,
            long ticket,
            long pending,
            int bookings,
            int completed,
            int cancelled,
            int noShows,
            int cuts,
            long discounts) {
    }

    public static Metrics metrics(
            List<PaymentLine> allPayments,
            List<RefundLine> allRefunds,
            List<ExpenseLine> allExpenses,
            List<AppointmentLine> allAppointments,
            LocalDate from,
            LocalDate to,
            ZoneId zone) {
        List<PaymentLine> payments = allPayments.stream()
                .filter(p -> inRange(TimeUtil.dayKey(p.receivedAt(), zone), from, to))
                .toList();
        List<RefundLine> refunds = allRefunds.stream()
                .filter(r -> inRange(TimeUtil.dayKey(r.createdAt(), zone), from, to))
                .toList();
        long received = payments.stream().mapToLong(PaymentLine::amount).sum();
        long returned = refunds.stream().mapToLong(RefundLine::amount).sum();
        long expenses = allExpenses.stream()
                .filter(e -> inRange(e.date(), from, to))
                .mapToLong(ExpenseLine::amount)
                .sum();

        List<AppointmentLine> bookings = allAppointments.stream()
                .filter(a -> inRange(TimeUtil.dayKey(a.startAt(), zone), from, to))
                .toList();
        List<AppointmentLine> completed = bookings.stream()
                .filter(a -> a.status() == AppointmentStatus.COMPLETED)
                .toList();

        // Ticket: somente pagamentos vinculados a reservas (pacotes ficam de fora).
        List<PaymentLine> bookingPayments = payments.stream().filter(p -> p.appointmentId() != null).toList();
        Set<String> paidAppointments = new HashSet<>();
        Set<String> bookingPaymentIds = new HashSet<>();
        for (PaymentLine p : bookingPayments) {
            paidAppointments.add(p.appointmentId());
            bookingPaymentIds.add(p.id());
        }
        long ticket = 0;
        if (!paidAppointments.isEmpty()) {
            long gross = bookingPayments.stream().mapToLong(PaymentLine::amount).sum();
            long back = refunds.stream()
                    .filter(r -> bookingPaymentIds.contains(r.paymentId()))
                    .mapToLong(RefundLine::amount)
                    .sum();
            ticket = Math.round((double) (gross - back) / paidAppointments.size());
        }

        long pending = bookings.stream()
                .filter(a -> !a.status().isVoided())
                .mapToLong(a -> pendingBalance(a.total(), a.discount(), a.paid()))
                .sum();

        return new Metrics(
                received,
                returned,
                received - returned,
                expenses,
                received - returned - expenses,
                ticket,
                pending,
                bookings.size(),
                completed.size(),
                (int) bookings.stream().filter(a -> a.status() == AppointmentStatus.CANCELLED).count(),
                (int) bookings.stream().filter(a -> a.status() == AppointmentStatus.NO_SHOW).count(),
                completed.stream().mapToInt(AppointmentLine::cuts).sum(),
                completed.stream().mapToLong(AppointmentLine::discount).sum());
    }

    private static boolean inRange(LocalDate day, LocalDate from, LocalDate to) {
        return !day.isBefore(from) && !day.isAfter(to);
    }

    public static long pendingBalance(int total, int discount, int paid) {
        return Math.max(0, (long) total - discount - paid);
    }

    /** Saldo ainda recebível de uma reserva (pode ser negativo se houver recebimento a maior). */
    public static long remaining(int total, int discount, int paid) {
        return (long) total - discount - paid;
    }

    /** Sinal: percentual do valor final, limitado ao saldo pendente. Arredonda para cima. */
    public static int depositAmount(int total, int discount, int paid, int percent) {
        long finalValue = (long) total - discount;
        long raw = (finalValue * percent + 99) / 100;
        return (int) Math.max(0, Math.min(raw, finalValue - paid));
    }

    public record CashSummary(
            long received,
            long refunds,
            long expenses,
            long cashIn,
            long cashRefunds,
            long cashExpenses,
            Map<String, Long> methods) {
    }

    /** Resumo do dia. As listas devem conter apenas movimentos do dia de caixa. */
    public static CashSummary cashSummary(
            List<PaymentLine> payments, List<RefundLine> refunds, List<ExpenseLine> expenses) {
        Map<PaymentMethod, Long> byMethod = new EnumMap<>(PaymentMethod.class);
        for (PaymentMethod m : PaymentMethod.values()) {
            byMethod.put(m, 0L);
        }
        for (PaymentLine p : payments) {
            byMethod.merge(p.method(), (long) p.amount(), Long::sum);
        }
        Map<String, Long> methods = new LinkedHashMap<>();
        for (PaymentMethod m : PaymentMethod.values()) {
            methods.put(m.value(), byMethod.get(m));
        }
        return new CashSummary(
                payments.stream().mapToLong(PaymentLine::amount).sum(),
                refunds.stream().mapToLong(RefundLine::amount).sum(),
                expenses.stream().mapToLong(ExpenseLine::amount).sum(),
                byMethod.get(PaymentMethod.CASH),
                refunds.stream().filter(r -> r.method() == PaymentMethod.CASH).mapToLong(RefundLine::amount).sum(),
                expenses.stream().filter(e -> e.method() == PaymentMethod.CASH).mapToLong(ExpenseLine::amount).sum(),
                methods);
    }

    /** Dinheiro esperado = abertura + entradas − estornos − despesas em dinheiro − sangrias. */
    public static long expectedCash(
            long opening, long cashIn, long cashRefunds, long cashExpenses, long withdrawals) {
        return opening + cashIn - cashRefunds - cashExpenses - withdrawals;
    }
}
