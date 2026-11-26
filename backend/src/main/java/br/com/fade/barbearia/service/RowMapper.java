package br.com.fade.barbearia.service;

import br.com.fade.barbearia.entity.AppointmentItem;
import br.com.fade.barbearia.entity.AuditLog;
import br.com.fade.barbearia.entity.AutomationSettings;
import br.com.fade.barbearia.entity.BarberService;
import br.com.fade.barbearia.entity.CashAdjustment;
import br.com.fade.barbearia.entity.CashSession;
import br.com.fade.barbearia.entity.ContactHistory;
import br.com.fade.barbearia.entity.Customer;
import br.com.fade.barbearia.entity.CustomerPreference;
import br.com.fade.barbearia.entity.Expense;
import br.com.fade.barbearia.entity.LoyaltyTransaction;
import br.com.fade.barbearia.entity.Notification;
import br.com.fade.barbearia.entity.OutboundMessage;
import br.com.fade.barbearia.entity.Payment;
import br.com.fade.barbearia.entity.Professional;
import br.com.fade.barbearia.entity.Refund;
import br.com.fade.barbearia.entity.ScheduleBlock;
import br.com.fade.barbearia.entity.ServicePackage;
import br.com.fade.barbearia.entity.WaitlistEntry;
import br.com.fade.barbearia.entity.WeeklyHours;
import br.com.fade.barbearia.web.Rows;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Converte entidades nas "linhas" JSON do site: chaves em snake_case, valores em centavos, datas em
 * ISO 8601 UTC com milissegundos. É o contrato que o front-end já consome.
 */
public final class RowMapper {
    private RowMapper() {
    }

    public static Map<String, Object> customer(Customer c) {
        return Rows.of(
                "id", c.getId(),
                "name", c.getName(),
                "phone", c.getPhone(),
                "email", c.getEmail(),
                "notes", c.getNotes(),
                "communication", c.isCommunication(),
                "created_at", Rows.iso(c.getCreatedAt()));
    }

    public static Map<String, Object> service(BarberService s) {
        return Rows.of(
                "id", s.getId(),
                "name", s.getName(),
                "description", s.getDescription(),
                "price", s.getPrice(),
                "duration", s.getDuration(),
                "preparation", s.getPreparation(),
                "active", s.isActive(),
                "category", s.getCategory());
    }

    public static Map<String, Object> professional(Professional p) {
        return Rows.of(
                "id", p.getId(),
                "name", p.getName(),
                "specialty", p.getSpecialty(),
                "active", p.isActive(),
                "commission_basis_points", p.getCommissionBasisPoints());
    }

    public static Map<String, Object> hours(WeeklyHours h) {
        return Rows.of(
                "professional_id", h.getProfessionalId(),
                "weekday", h.getWeekday(),
                "closed", h.isClosed(),
                "opening", h.getOpening(),
                "closing", h.getClosing(),
                "break_start", h.getBreakStart(),
                "break_end", h.getBreakEnd());
    }

    public static Map<String, Object> block(ScheduleBlock b) {
        return Rows.of(
                "id", b.getId(),
                "professional_id", b.getProfessionalId(),
                "start_at", Rows.iso(b.getStartAt()),
                "end_at", Rows.iso(b.getEndAt()),
                "reason", b.getReason());
    }

    public static Map<String, Object> item(AppointmentItem i) {
        return Rows.of(
                "id", i.getId(),
                "appointment_id", i.getAppointmentId(),
                "service_id", i.getServiceId(),
                "name", i.getName(),
                "price", i.getPrice(),
                "duration", i.getDuration(),
                "preparation", i.getPreparation(),
                "category", i.getCategory());
    }

    public static Map<String, Object> payment(
            Payment p,
            String recordedBy,
            String customerId,
            String customerName,
            String packageName,
            int refunded) {
        return Rows.of(
                "id", p.getId(),
                "appointment_id", p.getAppointmentId(),
                "package_purchase_id", p.getPackagePurchaseId(),
                "amount", p.getAmount(),
                "method", p.getMethod().value(),
                "received_at", Rows.iso(p.getReceivedAt()),
                "user_id", p.getUserId(),
                "recorded_by", recordedBy,
                "customer_id", customerId,
                "customer_name", customerName,
                "package_name", packageName,
                "refunded", refunded);
    }

    public static Map<String, Object> refund(Refund r, String recordedBy) {
        return Rows.of(
                "id", r.getId(),
                "payment_id", r.getPaymentId(),
                "amount", r.getAmount(),
                "reason", r.getReason(),
                "created_at", Rows.iso(r.getCreatedAt()),
                "user_id", r.getUserId(),
                "recorded_by", recordedBy);
    }

    public static Map<String, Object> expense(Expense e, String recordedBy) {
        return Rows.of(
                "id", e.getId(),
                "description", e.getDescription(),
                "category", e.getCategory(),
                "amount", e.getAmount(),
                "date", Rows.date(e.getExpenseDate()),
                "method", e.getMethod().value(),
                "notes", e.getNotes(),
                "user_id", e.getUserId(),
                "recorded_by", recordedBy,
                "created_at", Rows.iso(e.getCreatedAt()));
    }

    public static Map<String, Object> cash(CashSession c) {
        Map<String, Object> methods = new LinkedHashMap<>();
        methods.put("pix", c.getMethodPix());
        methods.put("cash", c.getMethodCash());
        methods.put("debit", c.getMethodDebit());
        methods.put("credit", c.getMethodCredit());
        methods.put("other", c.getMethodOther());
        return Rows.of(
                "id", c.getId(),
                "date", Rows.date(c.getBusinessDate()),
                "opening", c.getOpening(),
                "withdrawals", c.getWithdrawals(),
                "expected", c.getExpected(),
                "counted", c.getCounted(),
                "difference", c.getDifference(),
                "notes", c.getNotes(),
                "summary", Rows.of(
                        "received", c.getReceived(),
                        "refunds", c.getRefunds(),
                        "expenses", c.getExpenses(),
                        "cashIn", c.getCashIn(),
                        "cashRefunds", c.getCashRefunds(),
                        "cashExpenses", c.getCashExpenses(),
                        "methods", methods),
                "user_id", c.getUserId(),
                "created_at", Rows.iso(c.getCreatedAt()));
    }

    public static Map<String, Object> adjustment(CashAdjustment a) {
        return Rows.of(
                "id", a.getId(),
                "cash_session_id", a.getCashSessionId(),
                "amount", a.getAmount(),
                "reason", a.getReason(),
                "created_at", Rows.iso(a.getCreatedAt()),
                "user_id", a.getUserId());
    }

    public static Map<String, Object> waitlist(WaitlistEntry w, String serviceName) {
        return Rows.of(
                "id", w.getId(),
                "name", w.getName(),
                "phone", w.getPhone(),
                "service_id", w.getServiceId(),
                "service_name", serviceName,
                "date", Rows.date(w.getDesiredDate()),
                "start_minute", w.getStartMinute(),
                "end_minute", w.getEndMinute(),
                "consent", w.isConsent(),
                "status", w.getStatus().value(),
                "created_at", Rows.iso(w.getCreatedAt()));
    }

    public static Map<String, Object> audit(AuditLog a, Object detail) {
        return Rows.of(
                "id", a.getId(),
                "action", a.getAction(),
                "entity_id", a.getEntityId(),
                "actor", a.getActor(),
                "detail", detail,
                "created_at", Rows.iso(a.getCreatedAt()));
    }

    public static Map<String, Object> loyalty(LoyaltyTransaction t) {
        return Rows.of(
                "id", t.getId(),
                "customer_id", t.getCustomerId(),
                "appointment_id", t.getAppointmentId(),
                "kind", t.getKind().value(),
                "benefit", t.getBenefit(),
                "created_at", Rows.iso(t.getCreatedAt()));
    }

    public static Map<String, Object> notification(Notification n) {
        return Rows.of(
                "id", n.getId(),
                "kind", n.getKind(),
                "title", n.getTitle(),
                "detail", n.getDetail(),
                "appointment_id", n.getAppointmentId(),
                "read", n.getReadAt() != null,
                "created_at", Rows.iso(n.getCreatedAt()));
    }

    public static Map<String, Object> servicePackage(ServicePackage p, String serviceName) {
        return Rows.of(
                "id", p.getId(),
                "name", p.getName(),
                "service_id", p.getServiceId(),
                "service_name", serviceName,
                "credits", p.getCredits(),
                "price", p.getPrice(),
                "validity_days", p.getValidityDays(),
                "active", p.isActive());
    }

    public static Map<String, Object> message(OutboundMessage m) {
        return Rows.of(
                "id", m.getId(),
                "channel", m.getChannel().value(),
                "status", m.getStatus().value(),
                "attempts", m.getAttempts(),
                "last_error", m.getLastError(),
                "due_at", Rows.iso(m.getDueAt()),
                "sent_at", Rows.iso(m.getSentAt()));
    }

    public static Map<String, Object> automation(AutomationSettings a) {
        return Rows.of(
                "id", a.getId(),
                "reminders", a.isReminders(),
                "reminder_hours", a.getReminderHours(),
                "channel", a.getChannel().value(),
                "waitlist", a.isWaitlist(),
                "deposit_percent", a.getDepositPercent(),
                "last_run_at", Rows.iso(a.getLastRunAt()));
    }

    public static Map<String, Object> preference(CustomerPreference p) {
        if (p == null) {
            return Rows.of("clipper", "", "finish", "", "preferences", "", "photo_ids", List.of());
        }
        return Rows.of(
                "customer_id", p.getCustomerId(),
                "clipper", p.getClipper(),
                "finish", p.getFinish(),
                "preferences", p.getPreferences(),
                "photo_ids", List.of(),
                "updated_at", Rows.iso(p.getUpdatedAt()));
    }

    public static Map<String, Object> contact(ContactHistory c) {
        return Rows.of(
                "id", c.getId(),
                "customer_id", c.getCustomerId(),
                "channel", c.getChannel().value(),
                "note", c.getNote(),
                "user_id", c.getUserId(),
                "created_at", Rows.iso(c.getCreatedAt()));
    }
}
