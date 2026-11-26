package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.domain.FinanceMath;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.PaymentMethod;
import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.CashAdjustment;
import br.com.fade.barbearia.entity.CashSession;
import br.com.fade.barbearia.entity.Expense;
import br.com.fade.barbearia.entity.Payment;
import br.com.fade.barbearia.entity.Refund;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.CashAdjustmentRepository;
import br.com.fade.barbearia.repository.CashSessionRepository;
import br.com.fade.barbearia.repository.ExpenseRepository;
import br.com.fade.barbearia.repository.PaymentRepository;
import br.com.fade.barbearia.repository.RefundRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Financeiro: recebimentos (inclusive divididos), estornos, despesas, ajustes e fechamento de caixa.
 * Valores em centavos. Pagamentos e estornos são idempotentes pela chave enviada pelo cliente.
 * O fechamento do caixa é imutável: correções posteriores entram como ajustes separados e auditados.
 */
@Service
public class FinanceService implements ActionHandler {
    private static final int MAX_CENTS = 100_000_000;
    private static final Set<String> ACTIONS =
            Set.of("payment", "payment.split", "refund", "expense", "cash", "cash.adjust");

    private final PaymentRepository payments;
    private final RefundRepository refunds;
    private final ExpenseRepository expenses;
    private final CashSessionRepository cash;
    private final CashAdjustmentRepository adjustments;
    private final AppointmentRepository appointments;
    private final AppointmentService appointmentService;
    private final SettingsService settings;
    private final Audit audit;
    private final Clock clock;

    public FinanceService(
            PaymentRepository payments,
            RefundRepository refunds,
            ExpenseRepository expenses,
            CashSessionRepository cash,
            CashAdjustmentRepository adjustments,
            AppointmentRepository appointments,
            AppointmentService appointmentService,
            SettingsService settings,
            Audit audit,
            Clock clock) {
        this.payments = payments;
        this.refunds = refunds;
        this.expenses = expenses;
        this.cash = cash;
        this.adjustments = adjustments;
        this.appointments = appointments;
        this.appointmentService = appointmentService;
        this.settings = settings;
        this.audit = audit;
        this.clock = clock;
    }

    @Override
    public Set<String> actions() {
        return ACTIONS;
    }

    @Override
    public Map<String, Object> handle(String action, Payload p, String actor) {
        return switch (action) {
            case "payment", "payment.split" -> pay(action, p, actor);
            case "refund" -> refund(p, actor);
            case "expense" -> expense(p, actor);
            case "cash" -> closeCash(p, actor);
            case "cash.adjust" -> adjust(p, actor);
            default -> throw DomainException.notFound("Ação desconhecida.");
        };
    }

    /** Novas movimentações só entram em dia com o caixa aberto (um fechamento nunca é sobrescrito). */
    public void openFinancialDay(LocalDate date) {
        if (cash.existsByBusinessDate(date)) {
            throw new DomainException(
                    "O caixa desse dia já está fechado. Novas movimentações devem ser registradas em um dia aberto.");
        }
    }

    private record Part(int amount, PaymentMethod method) {
    }

    private Map<String, Object> pay(String action, Payload p, String actor) {
        String appointmentId = p.str("id");
        String key;
        List<Part> parts = new ArrayList<>();
        if ("payment".equals(action)) {
            key = p.str("key", 16, 200);
            parts.add(new Part(p.integer("amount", 1, MAX_CENTS), p.enumValue("method", PaymentMethod::fromValue)));
        } else {
            key = p.str("key", 16, 100);
            for (Payload part : p.objects("parts", 2, 5)) {
                parts.add(new Part(part.integer("amount", 1, MAX_CENTS), part.enumValue("method", PaymentMethod::fromValue)));
            }
        }
        List<Payment> old = new ArrayList<>();
        payments.findByIdempotencyKey(key).ifPresent(old::add);
        old.addAll(payments.findByIdempotencyKeyStartingWith(key + ":part:"));
        if (!old.isEmpty()) {
            boolean same = old.size() == parts.size();
            for (int i = 0; same && i < parts.size(); i++) {
                String expectedKey = partKey(key, i);
                Part part = parts.get(i);
                same = old.stream().anyMatch(r -> expectedKey.equals(r.getIdempotencyKey())
                        && appointmentId.equals(r.getAppointmentId())
                        && r.getAmount() == part.amount()
                        && r.getMethod() == part.method());
            }
            if (!same) {
                throw DomainException.conflict("Requisição já utilizada.");
            }
            return Rows.ok();
        }
        Appointment a = appointments.findById(appointmentId).orElse(null);
        if (a == null || a.getStatus() == AppointmentStatus.CANCELLED || a.getStatus() == AppointmentStatus.NO_SHOW) {
            throw new DomainException("Reserva inválida para pagamento.");
        }
        Map<String, Object> row = appointmentService.rows(List.of(a)).get(0);
        int paid = ((Number) row.get("paid")).intValue();
        long total = parts.stream().mapToLong(Part::amount).sum();
        if (total > FinanceMath.remaining(a.getTotal(), a.getDiscount(), paid)) {
            throw new DomainException("O valor excede o saldo pendente.");
        }
        openFinancialDay(settings.today());
        Instant now = clock.instant();
        for (int i = 0; i < parts.size(); i++) {
            Part part = parts.get(i);
            Payment pay = new Payment();
            pay.setId(Hashing.newId());
            pay.setAppointmentId(appointmentId);
            pay.setAmount(part.amount());
            pay.setMethod(part.method());
            pay.setReceivedAt(now);
            pay.setUserId(actor);
            pay.setIdempotencyKey(partKey(key, i));
            payments.save(pay);
            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("amount", part.amount());
            detail.put("method", part.method().value());
            detail.put("manual", true);
            if (parts.size() > 1) {
                detail.put("group", key);
            }
            audit.record("payment.recorded", pay.getId(), actor, detail);
        }
        return Rows.ok();
    }

    private static String partKey(String key, int index) {
        return index == 0 ? key : key + ":part:" + index;
    }

    private Map<String, Object> refund(Payload p, String actor) {
        String paymentId = p.str("id");
        int amount = p.integer("amount", 1, MAX_CENTS);
        String reason = p.str("reason", 3, 300);
        String key = p.str("key", 16, 200);
        var old = refunds.findByIdempotencyKey(key);
        if (old.isPresent()) {
            Refund r = old.get();
            if (!r.getPaymentId().equals(paymentId) || r.getAmount() != amount || !r.getReason().equals(reason)) {
                throw DomainException.conflict("Requisição já utilizada.");
            }
            return Rows.ok();
        }
        Payment pay = payments.findById(paymentId).orElse(null);
        if (pay != null && pay.getPackagePurchaseId() != null) {
            throw new DomainException("Revogue o pacote na área de pacotes antes de registrar a devolução.");
        }
        int refunded = pay == null ? 0 : refunds.findByPaymentId(paymentId).stream().mapToInt(Refund::getAmount).sum();
        if (pay == null || amount > pay.getAmount() - refunded) {
            throw new DomainException("O estorno excede o valor disponível.");
        }
        openFinancialDay(settings.today());
        Refund r = new Refund();
        r.setId(Hashing.newId());
        r.setPaymentId(paymentId);
        r.setAmount(amount);
        r.setReason(reason);
        r.setCreatedAt(clock.instant());
        r.setUserId(actor);
        r.setIdempotencyKey(key);
        refunds.save(r);
        audit.record("payment.refunded", r.getId(), actor, Map.of("amount", amount, "reason", reason));
        return Rows.ok();
    }

    private Map<String, Object> expense(Payload p, String actor) {
        String description = p.str("description", 2, 200);
        String category = p.str("category", 1, 60);
        int amount = p.integer("amount", 1, MAX_CENTS);
        LocalDate date = p.date("date");
        PaymentMethod method = p.enumValue("method", PaymentMethod::fromValue);
        String notes = p.text("notes", 1000, "");
        openFinancialDay(date);
        Expense e = new Expense();
        e.setId(Hashing.newId());
        e.setDescription(description);
        e.setCategory(category);
        e.setAmount(amount);
        e.setExpenseDate(date);
        e.setMethod(method);
        e.setNotes(notes);
        e.setUserId(actor);
        e.setCreatedAt(clock.instant());
        expenses.save(e);
        audit.record("expense.created", e.getId(), actor, Map.of("amount", amount));
        return Rows.ok();
    }

    private Map<String, Object> closeCash(Payload p, String actor) {
        LocalDate date = p.date("date");
        int opening = p.integer("opening", 0, Integer.MAX_VALUE);
        int withdrawals = p.integer("withdrawals", 0, Integer.MAX_VALUE);
        int counted = p.integer("counted", 0, Integer.MAX_VALUE);
        String notes = p.text("notes", 1000, "");
        if (date.isAfter(settings.today())) {
            throw new DomainException("Não é possível fechar um dia futuro.");
        }
        openFinancialDay(date);
        FinanceMath.CashSummary sum = summary(date);
        long expected = FinanceMath.expectedCash(opening, sum.cashIn(), sum.cashRefunds(), sum.cashExpenses(), withdrawals);
        long diff = counted - expected;
        if (diff != 0 && notes.trim().length() < 3) {
            throw new DomainException("Justifique a diferença no caixa.");
        }
        CashSession c = new CashSession();
        c.setId(Hashing.newId());
        c.setBusinessDate(date);
        c.setOpening(opening);
        c.setWithdrawals(withdrawals);
        c.setExpected(expected);
        c.setCounted(counted);
        c.setDifference(diff);
        c.setNotes(notes);
        c.setReceived(sum.received());
        c.setRefunds(sum.refunds());
        c.setExpenses(sum.expenses());
        c.setCashIn(sum.cashIn());
        c.setCashRefunds(sum.cashRefunds());
        c.setCashExpenses(sum.cashExpenses());
        c.setMethodPix(sum.methods().get("pix"));
        c.setMethodCash(sum.methods().get("cash"));
        c.setMethodDebit(sum.methods().get("debit"));
        c.setMethodCredit(sum.methods().get("credit"));
        c.setMethodOther(sum.methods().get("other"));
        c.setUserId(actor);
        c.setCreatedAt(clock.instant());
        cash.save(c);
        audit.record("cash.closed", c.getId(), actor, Map.of("difference", diff));
        return Rows.ok();
    }

    /** Ajuste posterior a um fechamento: registro separado, com motivo, sem alterar o fechamento original. */
    private Map<String, Object> adjust(Payload p, String actor) {
        String sessionId = p.str("id");
        int amount = p.integer("amount", -MAX_CENTS, MAX_CENTS);
        if (amount == 0) {
            throw new DomainException("Revise o campo \"amount\".");
        }
        String reason = p.str("reason", 3, 300);
        cash.findById(sessionId).orElseThrow(() -> DomainException.notFound("Fechamento de caixa não encontrado."));
        CashAdjustment a = new CashAdjustment();
        a.setId(Hashing.newId());
        a.setCashSessionId(sessionId);
        a.setAmount(amount);
        a.setReason(reason);
        a.setCreatedAt(clock.instant());
        a.setUserId(actor);
        adjustments.save(a);
        audit.record("cash.adjusted", sessionId, actor, Map.of("amount", amount, "reason", reason));
        return Rows.ok();
    }

    // ---- consultas ----

    /** Resumo do dia de caixa: recebimentos e estornos pela data local de registro, despesas pela data contábil. */
    @Transactional
    public FinanceMath.CashSummary summary(LocalDate date) {
        ZoneId zone = settings.zone();
        Instant from = TimeUtil.startOfDay(date, zone);
        Instant to = TimeUtil.startOfDay(date.plusDays(1), zone);
        List<FinanceMath.PaymentLine> paymentLines = new ArrayList<>();
        for (Payment p : payments.findByReceivedAtGreaterThanEqualAndReceivedAtLessThanOrderByReceivedAtDesc(from, to)) {
            paymentLines.add(new FinanceMath.PaymentLine(p.getId(), p.getAppointmentId(), p.getAmount(), p.getMethod(), p.getReceivedAt()));
        }
        List<Refund> dayRefunds = refunds.findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(from, to);
        Map<String, PaymentMethod> methodOf = new HashMap<>();
        if (!dayRefunds.isEmpty()) {
            for (Payment p : payments.findAllById(dayRefunds.stream().map(Refund::getPaymentId).toList())) {
                methodOf.put(p.getId(), p.getMethod());
            }
        }
        List<FinanceMath.RefundLine> refundLines = new ArrayList<>();
        for (Refund r : dayRefunds) {
            refundLines.add(new FinanceMath.RefundLine(r.getId(), r.getPaymentId(), r.getAmount(), r.getCreatedAt(),
                    methodOf.getOrDefault(r.getPaymentId(), PaymentMethod.OTHER)));
        }
        List<FinanceMath.ExpenseLine> expenseLines = new ArrayList<>();
        for (Expense e : expenses.findByExpenseDate(date)) {
            expenseLines.add(new FinanceMath.ExpenseLine(e.getExpenseDate(), e.getAmount(), e.getMethod()));
        }
        return FinanceMath.cashSummary(paymentLines, refundLines, expenseLines);
    }

    /** Resumo no formato do site (chaves em camelCase). */
    @Transactional
    public Map<String, Object> summaryView(LocalDate date) {
        FinanceMath.CashSummary s = summary(date);
        return Rows.of(
                "date", Rows.date(date),
                "closed", cash.existsByBusinessDate(date),
                "received", s.received(),
                "refunds", s.refunds(),
                "expenses", s.expenses(),
                "cashIn", s.cashIn(),
                "cashRefunds", s.cashRefunds(),
                "cashExpenses", s.cashExpenses(),
                "methods", s.methods());
    }
}
