package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.CapacityCalculator;
import br.com.fade.barbearia.entity.AuditLog;
import br.com.fade.barbearia.entity.Customer;
import br.com.fade.barbearia.entity.PackagePurchase;
import br.com.fade.barbearia.entity.Payment;
import br.com.fade.barbearia.entity.Professional;
import br.com.fade.barbearia.entity.Refund;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.AuditLogRepository;
import br.com.fade.barbearia.repository.CashAdjustmentRepository;
import br.com.fade.barbearia.repository.CashSessionRepository;
import br.com.fade.barbearia.repository.CustomerRepository;
import br.com.fade.barbearia.repository.ExpenseRepository;
import br.com.fade.barbearia.repository.BarberServiceRepository;
import br.com.fade.barbearia.repository.LoyaltyRepository;
import br.com.fade.barbearia.repository.PackagePurchaseRepository;
import br.com.fade.barbearia.repository.PaymentRepository;
import br.com.fade.barbearia.repository.RefundRepository;
import br.com.fade.barbearia.repository.ScheduleBlockRepository;
import br.com.fade.barbearia.repository.UserRepository;
import br.com.fade.barbearia.repository.WaitlistRepository;
import br.com.fade.barbearia.web.Rows;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Retrato completo do painel (mesmo formato do {@code GET /api/snapshot} do site) e revisão para atualização leve. */
@Service
public class SnapshotService {
    private final SettingsService settings;
    private final AvailabilityService availability;
    private final AppointmentService appointmentService;
    private final ProfessionalService professionalService;
    private final NotificationService notifications;
    private final CustomerRepository customers;
    private final BarberServiceRepository services;
    private final PaymentRepository payments;
    private final RefundRepository refunds;
    private final ExpenseRepository expenses;
    private final ScheduleBlockRepository blocks;
    private final CashSessionRepository cash;
    private final CashAdjustmentRepository adjustments;
    private final WaitlistRepository waitlist;
    private final AuditLogRepository audit;
    private final LoyaltyRepository loyalty;
    private final PackagePurchaseRepository purchases;
    private final AppointmentRepository appointments;
    private final UserRepository users;
    private final Json json;

    public SnapshotService(
            SettingsService settings,
            AvailabilityService availability,
            AppointmentService appointmentService,
            ProfessionalService professionalService,
            NotificationService notifications,
            CustomerRepository customers,
            BarberServiceRepository services,
            PaymentRepository payments,
            RefundRepository refunds,
            ExpenseRepository expenses,
            ScheduleBlockRepository blocks,
            CashSessionRepository cash,
            CashAdjustmentRepository adjustments,
            WaitlistRepository waitlist,
            AuditLogRepository audit,
            LoyaltyRepository loyalty,
            PackagePurchaseRepository purchases,
            AppointmentRepository appointments,
            UserRepository users,
            Json json) {
        this.settings = settings;
        this.availability = availability;
        this.appointmentService = appointmentService;
        this.professionalService = professionalService;
        this.notifications = notifications;
        this.customers = customers;
        this.services = services;
        this.payments = payments;
        this.refunds = refunds;
        this.expenses = expenses;
        this.blocks = blocks;
        this.cash = cash;
        this.adjustments = adjustments;
        this.waitlist = waitlist;
        this.audit = audit;
        this.loyalty = loyalty;
        this.purchases = purchases;
        this.appointments = appointments;
        this.users = users;
        this.json = json;
    }

    /** Identifica a última alteração (último registro de auditoria + dia); o painel só recarrega se mudar. */
    @Transactional
    public String revision() {
        List<AuditLog> latest = audit.findTop200ByOrderByCreatedAtDesc();
        AuditLog last = latest.isEmpty() ? null : latest.get(0);
        return (last == null ? "empty" : last.getId()) + ":" + (last == null ? "" : Rows.iso(last.getCreatedAt())) + ":"
                + settings.today().format(DateTimeFormatter.ISO_LOCAL_DATE);
    }

    @Transactional
    public Map<String, Object> snapshot() {
        LocalDate today = settings.today();
        CapacityCalculator.Capacity c = availability.teamCapacity(today);

        Map<String, String> userName = new HashMap<>();
        users.findAll().forEach(u -> userName.put(u.getId(), u.getName()));
        Map<String, Customer> customerById = new HashMap<>();
        List<Map<String, Object>> customerRows = new ArrayList<>();
        for (Customer x : customers.findAllByOrderByNameAsc()) {
            customerById.put(x.getId(), x);
            customerRows.add(RowMapper.customer(x));
        }
        Map<String, Map<String, Object>> appointmentRow = new HashMap<>();
        List<Map<String, Object>> appointmentRows = appointmentService.allRows();
        appointmentRows.forEach(r -> appointmentRow.put((String) r.get("id"), r));
        Map<String, PackagePurchase> purchaseById = purchases.findAll().stream().collect(Collectors.toMap(PackagePurchase::getId, p -> p));
        Map<String, Integer> refunded = new HashMap<>();
        List<Map<String, Object>> refundRows = new ArrayList<>();
        List<Refund> allRefunds = new ArrayList<>(refunds.findAll());
        allRefunds.sort(Comparator.comparing(Refund::getCreatedAt).reversed());
        for (Refund r : allRefunds) {
            refunded.merge(r.getPaymentId(), r.getAmount(), Integer::sum);
            refundRows.add(RowMapper.refund(r, userName.get(r.getUserId())));
        }
        List<Payment> allPayments = new ArrayList<>(payments.findAll());
        allPayments.sort(Comparator.comparing(Payment::getReceivedAt).reversed());
        List<Map<String, Object>> paymentRows = new ArrayList<>();
        for (Payment p : allPayments) {
            String customerId = null;
            String packageName = null;
            if (p.getAppointmentId() != null && appointmentRow.get(p.getAppointmentId()) != null) {
                customerId = (String) appointmentRow.get(p.getAppointmentId()).get("customer_id");
            }
            if (p.getPackagePurchaseId() != null && purchaseById.get(p.getPackagePurchaseId()) != null) {
                PackagePurchase pp = purchaseById.get(p.getPackagePurchaseId());
                customerId = pp.getCustomerId();
                packageName = pp.getName();
            }
            Customer owner = customerId == null ? null : customerById.get(customerId);
            paymentRows.add(RowMapper.payment(p, userName.get(p.getUserId()), customerId, owner == null ? null : owner.getName(),
                    packageName, refunded.getOrDefault(p.getId(), 0)));
        }
        List<Map<String, Object>> expenseRows = new ArrayList<>();
        expenses.findAll().stream()
                .sorted(Comparator.comparing(br.com.fade.barbearia.entity.Expense::getExpenseDate).reversed())
                .forEach(e -> expenseRows.add(RowMapper.expense(e, userName.get(e.getUserId()))));
        Map<String, String> serviceName = new HashMap<>();
        List<Map<String, Object>> serviceRows = new ArrayList<>();
        services.findAllByOrderByNameAsc().forEach(s -> {
            serviceName.put(s.getId(), s.getName());
            serviceRows.add(RowMapper.service(s));
        });
        List<Map<String, Object>> waitlistRows = new ArrayList<>();
        waitlist.findAllByOrderByCreatedAtAsc().forEach(w -> waitlistRows.add(RowMapper.waitlist(w, serviceName.get(w.getServiceId()))));
        List<Map<String, Object>> auditRows = new ArrayList<>();
        for (AuditLog a : audit.findTop200ByOrderByCreatedAtDesc()) {
            auditRows.add(RowMapper.audit(a, a.getDetail() == null || a.getDetail().isBlank() ? Map.of() : json.readMap(a.getDetail())));
        }
        List<Map<String, Object>> professionalRows = new ArrayList<>();
        for (Map<String, Object> p : professionalService.list()) {
            professionalRows.add(Rows.of("id", p.get("id"), "name", p.get("name"), "specialty", p.get("specialty"), "active", p.get("active")));
        }

        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("revision", revision());
        out.put("demo", false);
        out.put("capacity", Rows.of(
                "workingMinutes", c.workingMinutes(), "bookedMinutes", c.bookedMinutes(), "blockedMinutes", c.blockedMinutes(),
                "freeMinutes", c.freeMinutes(), "freeSlots", c.freeSlots(), "serviceName", c.serviceName(), "occupation", c.occupation()));
        out.put("today", today.toString());
        out.put("settings", settings.view(settings.current()));
        out.put("professionals", professionalRows);
        out.put("weeklyHours", professionalService.hours());
        out.put("services", serviceRows);
        out.put("appointments", appointmentRows);
        out.put("customers", customerRows);
        out.put("payments", paymentRows);
        out.put("refunds", refundRows);
        out.put("expenses", expenseRows);
        out.put("blocks", blocks.findAllByOrderByStartAtAsc().stream().map(RowMapper::block).toList());
        out.put("cash", cash.findAllByOrderByBusinessDateDesc().stream().map(RowMapper::cash).toList());
        out.put("notifications", notifications.list(false).get("notifications"));
        out.put("waitlist", waitlistRows);
        out.put("audit", auditRows);
        out.put("loyalty", loyalty.findAll().stream().map(RowMapper::loyalty).toList());
        out.put("gallery", List.of());
        out.put("adjustments", adjustments.findAllByOrderByCreatedAtDesc().stream().map(RowMapper::adjustment).toList());
        return out;
    }
}
