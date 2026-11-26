package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.domain.DepositStatus;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.FinanceMath;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.PaymentMethod;
import br.com.fade.barbearia.domain.UserRole;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.AppUser;
import br.com.fade.barbearia.entity.DepositOrder;
import br.com.fade.barbearia.entity.Payment;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.DepositOrderRepository;
import br.com.fade.barbearia.repository.PaymentRepository;
import br.com.fade.barbearia.repository.UserRepository;
import br.com.fade.barbearia.web.Rows;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Etapas transacionais do sinal online. Ficam em um bean separado de {@link DepositService} para que as chamadas
 * ao provedor (HTTP) nunca aconteçam dentro de uma transação que segura a trava da agenda.
 */
@Service
public class DepositStore {
    public static final String PAYMENT_USER = "payment-service";

    /** Pedido de sinal já gravado; {@code url} só existe quando o checkout já foi criado. */
    public record Intent(String url, String orderId, int amount, Instant start) {
    }

    private final BookingService booking;
    private final AppointmentService appointmentService;
    private final AppointmentRepository appointments;
    private final DepositOrderRepository orders;
    private final PaymentRepository payments;
    private final UserRepository users;
    private final FinanceService finance;
    private final SettingsService settings;
    private final Audit audit;
    private final Clock clock;

    public DepositStore(
            BookingService booking,
            AppointmentService appointmentService,
            AppointmentRepository appointments,
            DepositOrderRepository orders,
            PaymentRepository payments,
            UserRepository users,
            FinanceService finance,
            SettingsService settings,
            Audit audit,
            Clock clock) {
        this.booking = booking;
        this.appointmentService = appointmentService;
        this.appointments = appointments;
        this.orders = orders;
        this.payments = payments;
        this.users = users;
        this.finance = finance;
        this.settings = settings;
        this.audit = audit;
        this.clock = clock;
    }

    /** Grava o pedido antes de falar com o provedor, para que uma falha reaproveite a mesma referência externa. */
    @Transactional
    public Intent prepare(String token) {
        settings.lock();
        Appointment a = booking.findByToken(token);
        if (!EnumSet.of(AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED).contains(a.getStatus())
                || !a.getStartAt().isAfter(clock.instant())) {
            throw new DomainException("Esta reserva não está disponível para sinal.");
        }
        int percent = settings.automation().getDepositPercent();
        if (percent <= 0) {
            throw new DomainException("Sinal desativado.");
        }
        int paid = ((Number) appointmentService.rows(List.of(a)).get(0).get("paid")).intValue();
        int amount = FinanceMath.depositAmount(a.getTotal(), a.getDiscount(), paid, percent);
        if (amount <= 0) {
            throw new DomainException("Não há saldo pendente.");
        }
        if (orders.existsByAppointmentIdAndStatus(a.getId(), DepositStatus.PAID)) {
            throw new DomainException("O sinal desta reserva já foi recebido.");
        }
        Optional<DepositOrder> existing =
                orders.findFirstByAppointmentIdAndStatusOrderByCreatedAtDesc(a.getId(), DepositStatus.PENDING);
        if (existing.isPresent() && existing.get().getCheckoutUrl() != null) {
            DepositOrder o = existing.get();
            return new Intent(o.getCheckoutUrl(), o.getId(), o.getAmount(), a.getStartAt());
        }
        DepositOrder order = existing.orElseGet(() -> {
            DepositOrder o = new DepositOrder();
            o.setId(Hashing.newId());
            o.setAppointmentId(a.getId());
            o.setAmount(amount);
            o.setStatus(DepositStatus.PENDING);
            o.setCreatedAt(clock.instant());
            return orders.save(o);
        });
        return new Intent(null, order.getId(), order.getAmount(), a.getStartAt());
    }

    @Transactional
    public void saveCheckout(String orderId, String providerId, String url) {
        settings.lock();
        orders.findById(orderId).ifPresent(o -> {
            if (o.getCheckoutUrl() == null) {
                o.setProviderId(providerId);
                o.setCheckoutUrl(url);
                orders.save(o);
            }
        });
        audit.record("deposit.checkout_created", orderId, "visitor");
    }

    /**
     * Confere um pagamento aprovado consultado no provedor e o lança no caixa. Idempotente por id do pagamento;
     * um pagamento tardio (após cancelamento) continua sendo dinheiro recebido e fica marcado para revisão.
     */
    @Transactional
    public Map<String, Object> reconcile(Map<String, Object> payment) {
        if (!"approved".equals(payment.get("status"))) {
            return Rows.of("ok", true);
        }
        settings.lock();
        String orderId = String.valueOf(payment.getOrDefault("external_reference", ""));
        DepositOrder order = orders.findById(orderId).orElseThrow(() -> DomainException.notFound("Pedido não encontrado."));
        int amount = new BigDecimal(String.valueOf(payment.get("transaction_amount")))
                .movePointRight(2)
                .setScale(0, RoundingMode.HALF_UP)
                .intValueExact();
        if (!"BRL".equals(payment.get("currency_id")) || amount != order.getAmount()) {
            throw new DomainException("O valor recebido não corresponde ao sinal.", 409);
        }
        String key = "mercadopago:" + payment.get("id");
        if (payments.existsByIdempotencyKey(key)) {
            return Rows.of("ok", true);
        }
        Appointment a = appointments.findById(order.getAppointmentId())
                .orElseThrow(() -> DomainException.notFound("Atendimento não encontrado."));
        int paidBefore = ((Number) appointmentService.rows(List.of(a)).get(0).get("paid")).intValue();
        finance.openFinancialDay(settings.today());
        if (!users.existsById(PAYMENT_USER)) {
            AppUser u = new AppUser();
            u.setId(PAYMENT_USER);
            u.setName("Pagamentos online");
            u.setEmail("payments@system.invalid");
            u.setPasswordHash("disabled");
            u.setRole(UserRole.STAFF);
            u.setCreatedAt(clock.instant());
            users.save(u);
        }
        String type = String.valueOf(payment.get("payment_type_id"));
        PaymentMethod method = "credit_card".equals(type)
                ? PaymentMethod.CREDIT
                : "debit_card".equals(type) ? PaymentMethod.DEBIT : PaymentMethod.PIX;
        Payment p = new Payment();
        p.setId(Hashing.newId());
        p.setAppointmentId(a.getId());
        p.setAmount(amount);
        p.setMethod(method);
        p.setReceivedAt(clock.instant());
        p.setUserId(PAYMENT_USER);
        p.setIdempotencyKey(key);
        payments.save(p);
        order.setStatus(DepositStatus.PAID);
        order.setPaidAt(clock.instant());
        orders.save(order);
        if (a.getStatus() == AppointmentStatus.PENDING) {
            a.setStatus(AppointmentStatus.CONFIRMED);
            appointments.save(a);
        }
        boolean review = a.getStatus() == AppointmentStatus.CANCELLED
                || a.getStatus() == AppointmentStatus.NO_SHOW
                || amount > a.getTotal() - a.getDiscount() - paidBefore;
        audit.record("deposit.paid", orderId, PAYMENT_USER,
                Rows.of("amount", amount, "paymentId", String.valueOf(payment.get("id")), "requiresReview", review));
        return Rows.of("ok", true);
    }
}
