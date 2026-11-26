package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.domain.Csv;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.FinanceMath;
import br.com.fade.barbearia.domain.ReportMath;
import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.Expense;
import br.com.fade.barbearia.entity.Payment;
import br.com.fade.barbearia.entity.Professional;
import br.com.fade.barbearia.entity.Refund;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.ExpenseRepository;
import br.com.fade.barbearia.repository.PaymentRepository;
import br.com.fade.barbearia.repository.ProfessionalRepository;
import br.com.fade.barbearia.repository.RefundRepository;
import br.com.fade.barbearia.web.Rows;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Relatórios por período: faturamento, serviços mais realizados, ticket médio e desempenho por barbeiro.
 * Todos os números vêm do banco no momento da consulta (recebido − estornado, despesas pela data contábil,
 * atendimentos pela data local da barbearia). Períodos de até 366 dias.
 */
@Service
public class ReportService {
    static final int MAX_DAYS = 366;

    private final PaymentRepository payments;
    private final RefundRepository refunds;
    private final ExpenseRepository expenses;
    private final AppointmentRepository appointments;
    private final ProfessionalRepository professionals;
    private final AppointmentService appointmentService;
    private final ProfessionalService professionalService;
    private final SettingsService settings;

    public ReportService(
            PaymentRepository payments,
            RefundRepository refunds,
            ExpenseRepository expenses,
            AppointmentRepository appointments,
            ProfessionalRepository professionals,
            AppointmentService appointmentService,
            ProfessionalService professionalService,
            SettingsService settings) {
        this.payments = payments;
        this.refunds = refunds;
        this.expenses = expenses;
        this.appointments = appointments;
        this.professionals = professionals;
        this.appointmentService = appointmentService;
        this.professionalService = professionalService;
        this.settings = settings;
    }

    /** Valida o período ({@code from <= to}, até 366 dias). */
    public static void checkRange(LocalDate from, LocalDate to) {
        if (to.isBefore(from)) {
            throw new DomainException("O fim do período deve ser igual ou posterior ao início.");
        }
        if (ChronoUnit.DAYS.between(from, to) >= MAX_DAYS) {
            throw new DomainException("O período máximo é de 366 dias.");
        }
    }

    @Transactional
    public Map<String, Object> summary(LocalDate from, LocalDate to) {
        checkRange(from, to);
        ZoneId zone = settings.zone();
        Instant start = TimeUtil.startOfDay(from, zone);
        Instant end = TimeUtil.startOfDay(to.plusDays(1), zone);

        List<Payment> pays = payments.findByReceivedAtGreaterThanEqualAndReceivedAtLessThanOrderByReceivedAtDesc(start, end);
        List<Refund> backs = refunds.findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(start, end);
        List<Expense> costs = expenses.findByExpenseDateBetweenOrderByExpenseDateDescCreatedAtDesc(from, to);
        List<Appointment> booked = appointments.findInRange(start, end);
        List<Map<String, Object>> rows = appointmentService.rows(booked);

        Map<String, Payment> paymentById = new HashMap<>();
        pays.forEach(p -> paymentById.put(p.getId(), p));
        List<FinanceMath.PaymentLine> paymentLines = new ArrayList<>();
        for (Payment p : pays) {
            paymentLines.add(new FinanceMath.PaymentLine(p.getId(), p.getAppointmentId(), p.getAmount(), p.getMethod(), p.getReceivedAt()));
        }
        List<FinanceMath.RefundLine> refundLines = new ArrayList<>();
        for (Refund r : backs) {
            Payment original = paymentById.containsKey(r.getPaymentId())
                    ? paymentById.get(r.getPaymentId())
                    : payments.findById(r.getPaymentId()).orElse(null);
            refundLines.add(new FinanceMath.RefundLine(r.getId(), r.getPaymentId(), r.getAmount(), r.getCreatedAt(),
                    original == null ? br.com.fade.barbearia.domain.PaymentMethod.OTHER : original.getMethod()));
        }
        List<FinanceMath.ExpenseLine> expenseLines = new ArrayList<>();
        for (Expense e : costs) {
            expenseLines.add(new FinanceMath.ExpenseLine(e.getExpenseDate(), e.getAmount(), e.getMethod()));
        }
        List<FinanceMath.AppointmentLine> lines = new ArrayList<>();
        List<ReportMath.SoldItem> sold = new ArrayList<>();
        List<ReportMath.CategoryAmount> categories = new ArrayList<>();
        Map<LocalDate, Integer> completedByDay = new HashMap<>();
        Map<String, Integer> cutsByAppointment = new HashMap<>();
        for (Map<String, Object> r : rows) {
            AppointmentStatus status = AppointmentStatus.fromValue((String) r.get("status"));
            Instant startAt = Instant.parse((String) r.get("start_at"));
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> services = (List<Map<String, Object>>) r.get("services");
            int cuts = (int) services.stream().filter(s -> "Corte".equals(s.get("category"))).count();
            lines.add(new FinanceMath.AppointmentLine(startAt, status, ((Number) r.get("total")).intValue(),
                    ((Number) r.get("discount")).intValue(), ((Number) r.get("paid")).intValue(), cuts));
            if (status == AppointmentStatus.COMPLETED) {
                cutsByAppointment.put((String) r.get("id"), cuts);
                completedByDay.merge(TimeUtil.dayKey(startAt, zone), 1, Integer::sum);
                for (Map<String, Object> s : services) {
                    sold.add(new ReportMath.SoldItem((String) s.get("service_id"), (String) s.get("name"),
                            (String) s.get("category"), ((Number) s.get("price")).intValue()));
                    categories.add(new ReportMath.CategoryAmount((String) s.get("category"), ((Number) s.get("price")).longValue()));
                }
            }
        }
        FinanceMath.Metrics m = FinanceMath.metrics(paymentLines, refundLines, expenseLines, lines, from, to, zone);

        Map<LocalDate, Long> receivedByDay = new HashMap<>();
        Map<LocalDate, Long> returnedByDay = new HashMap<>();
        Map<String, Long> byMethod = new LinkedHashMap<>();
        for (br.com.fade.barbearia.domain.PaymentMethod pm : br.com.fade.barbearia.domain.PaymentMethod.values()) {
            byMethod.put(pm.value(), 0L);
        }
        for (Payment p : pays) {
            receivedByDay.merge(TimeUtil.dayKey(p.getReceivedAt(), zone), (long) p.getAmount(), Long::sum);
            byMethod.merge(p.getMethod().value(), (long) p.getAmount(), Long::sum);
        }
        for (Refund r : backs) {
            returnedByDay.merge(TimeUtil.dayKey(r.getCreatedAt(), zone), (long) r.getAmount(), Long::sum);
        }
        List<Map<String, Object>> daily = new ArrayList<>();
        for (ReportMath.DayPoint d : ReportMath.dailySeries(from, to, receivedByDay, returnedByDay, completedByDay)) {
            daily.add(Rows.of("date", d.date().toString(), "received", d.received(), "returned", d.returned(),
                    "net", d.received() - d.returned(), "completed", d.completed()));
        }
        List<Map<String, Object>> top = new ArrayList<>();
        for (ReportMath.TopService t : ReportMath.topServices(sold, 10)) {
            top.add(Rows.of("service_id", t.serviceId(), "name", t.name(), "category", t.category(), "count", t.count(), "revenue", t.revenue()));
        }
        List<Map<String, Object>> byCategory = new ArrayList<>();
        for (ReportMath.CategoryAmount c : ReportMath.byCategory(categories)) {
            byCategory.add(Rows.of("category", c.category(), "amount", c.amount()));
        }

        // Desempenho por barbeiro: comissão estimada com a % guardada em cada atendimento.
        List<ReportMath.Completed> completedRows = new ArrayList<>();
        for (Map<String, Object> c : professionalService.commissionRows(start, end, null)) {
            completedRows.add(new ReportMath.Completed(
                    (String) c.get("professional_id"),
                    cutsByAppointment.getOrDefault((String) c.get("id"), 0),
                    ((Number) c.get("received")).longValue(),
                    ((Number) c.get("package_value")).longValue(),
                    ((Number) c.get("commission_basis_points")).intValue()));
        }
        Map<String, String> names = new HashMap<>();
        for (Professional p : professionals.findAll()) {
            names.put(p.getId(), p.getName());
        }
        List<Map<String, Object>> performance = new ArrayList<>();
        for (ReportMath.ProfessionalPerformance p : ReportMath.byProfessional(completedRows)) {
            performance.add(Rows.of("professional_id", p.professionalId(), "professional_name", names.get(p.professionalId()),
                    "completed", p.completed(), "cuts", p.cuts(), "received", p.received(),
                    "commission", p.commission(), "average_ticket", p.averageTicket()));
        }

        Map<String, Object> totals = Rows.of(
                "received", m.received(),
                "returned", m.returned(),
                "net", m.net(),
                "expenses", m.expenses(),
                "result", m.result(),
                "ticket", m.ticket(),
                "pending", m.pending(),
                "bookings", m.bookings(),
                "completed", m.completed(),
                "cancelled", m.cancelled(),
                "no_shows", m.noShows(),
                "cuts", m.cuts(),
                "discounts", m.discounts());
        return Rows.of(
                "from", from.toString(),
                "to", to.toString(),
                "totals", totals,
                "goal", goal(to, zone),
                "daily", daily,
                "top_services", top,
                "by_category", byCategory,
                "by_method", byMethod,
                "professionals", performance);
    }

    /** Meta mensal de faturamento líquido do mês de {@code reference}. */
    private Map<String, Object> goal(LocalDate reference, ZoneId zone) {
        long goal = settings.current().getMonthlyGoal();
        YearMonth month = YearMonth.from(reference);
        Instant start = TimeUtil.startOfDay(month.atDay(1), zone);
        Instant end = TimeUtil.startOfDay(month.plusMonths(1).atDay(1), zone);
        long received = payments.findByReceivedAtGreaterThanEqualAndReceivedAtLessThanOrderByReceivedAtDesc(start, end).stream()
                .mapToLong(Payment::getAmount).sum()
                - refunds.findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(start, end).stream()
                        .mapToLong(Refund::getAmount).sum();
        return Rows.of("month", month.toString(), "goal", goal, "net", received,
                "percent", goal <= 0 ? 0 : Math.round(received * 100.0 / goal));
    }

    /** CSV (separador ponto e vírgula, UTF-8 com BOM) com totais, série diária e serviços mais realizados. */
    @Transactional
    public String csv(LocalDate from, LocalDate to) {
        Map<String, Object> s = summary(from, to);
        @SuppressWarnings("unchecked")
        Map<String, Object> t = (Map<String, Object>) s.get("totals");
        StringBuilder sb = new StringBuilder("﻿");
        sb.append(Csv.row(List.of("Relatório", from + " a " + to)));
        String[][] labels = {{"Recebido", "received"}, {"Estornado", "returned"}, {"Líquido", "net"}, {"Despesas", "expenses"},
            {"Resultado", "result"}, {"Ticket médio", "ticket"}, {"Saldo pendente", "pending"}};
        for (String[] l : labels) {
            sb.append(Csv.row(List.of(l[0], Csv.cents(((Number) t.get(l[1])).longValue()))));
        }
        for (String[] l : new String[][] {{"Agendamentos", "bookings"}, {"Concluídos", "completed"}, {"Cancelados", "cancelled"},
            {"Faltas", "no_shows"}}) {
            sb.append(Csv.row(List.of(l[0], t.get(l[1]))));
        }
        sb.append("\r\n").append(Csv.row(List.of("Data", "Recebido", "Estornado", "Líquido", "Concluídos")));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> daily = (List<Map<String, Object>>) s.get("daily");
        for (Map<String, Object> d : daily) {
            sb.append(Csv.row(List.of(d.get("date"), Csv.cents(((Number) d.get("received")).longValue()),
                    Csv.cents(((Number) d.get("returned")).longValue()), Csv.cents(((Number) d.get("net")).longValue()),
                    d.get("completed"))));
        }
        sb.append("\r\n").append(Csv.row(List.of("Serviço", "Categoria", "Quantidade", "Faturamento")));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> top = (List<Map<String, Object>>) s.get("top_services");
        for (Map<String, Object> x : top) {
            sb.append(Csv.row(List.of(x.get("name"), x.get("category"), x.get("count"),
                    Csv.cents(((Number) x.get("revenue")).longValue()))));
        }
        sb.append("\r\n").append(Csv.row(List.of("Barbeiro", "Atendimentos", "Cortes", "Recebido", "Comissão estimada", "Ticket médio")));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> pros = (List<Map<String, Object>>) s.get("professionals");
        for (Map<String, Object> x : pros) {
            sb.append(Csv.row(List.of(String.valueOf(x.get("professional_name")), x.get("completed"), x.get("cuts"),
                    Csv.cents(((Number) x.get("received")).longValue()), Csv.cents(((Number) x.get("commission")).longValue()),
                    Csv.cents(((Number) x.get("average_ticket")).longValue()))));
        }
        return sb.toString();
    }
}
