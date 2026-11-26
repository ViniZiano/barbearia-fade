package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.AppointmentRules;
import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.domain.Attendance;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.AppointmentItem;
import br.com.fade.barbearia.entity.BarbershopSettings;
import br.com.fade.barbearia.entity.Customer;
import br.com.fade.barbearia.entity.Payment;
import br.com.fade.barbearia.entity.PackageRedemption;
import br.com.fade.barbearia.entity.Professional;
import br.com.fade.barbearia.entity.Refund;
import br.com.fade.barbearia.entity.ScheduleOccupancy;
import br.com.fade.barbearia.repository.AppointmentItemRepository;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.CustomerRepository;
import br.com.fade.barbearia.repository.PackageRedemptionRepository;
import br.com.fade.barbearia.repository.PaymentRepository;
import br.com.fade.barbearia.repository.ProfessionalRepository;
import br.com.fade.barbearia.repository.RefundRepository;
import br.com.fade.barbearia.repository.ScheduleOccupancyRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Ciclo de vida do atendimento: confirmar, iniciar, concluir, cancelar, registrar falta, remarcar, anotar e
 * corrigir o contato. As mesmas regras valem para o painel e para o link pessoal do cliente (visitante),
 * que só pode confirmar, remarcar, cancelar e corrigir o próprio contato, respeitando a antecedência mínima.
 */
@Service
public class AppointmentService implements ActionHandler {
    private static final Set<String> ACTIONS = Set.of(
            "appointment.confirm", "appointment.start", "appointment.complete", "appointment.cancel",
            "appointment.no_show", "appointment.reschedule", "appointment.notes", "appointment.profile");
    private static final Set<String> VISITOR_ACTIONS = Set.of("cancel", "reschedule", "profile", "confirm");

    private final AppointmentRepository appointments;
    private final AppointmentItemRepository items;
    private final CustomerRepository customers;
    private final ProfessionalRepository professionals;
    private final PaymentRepository payments;
    private final RefundRepository refunds;
    private final PackageRedemptionRepository redemptions;
    private final ScheduleOccupancyRepository occupancy;
    private final SettingsService settings;
    private final AvailabilityService availability;
    private final NotificationService notifications;
    private final LoyaltyService loyalty;
    private final Audit audit;
    private final Clock clock;

    public AppointmentService(
            AppointmentRepository appointments,
            AppointmentItemRepository items,
            CustomerRepository customers,
            ProfessionalRepository professionals,
            PaymentRepository payments,
            RefundRepository refunds,
            PackageRedemptionRepository redemptions,
            ScheduleOccupancyRepository occupancy,
            SettingsService settings,
            AvailabilityService availability,
            NotificationService notifications,
            LoyaltyService loyalty,
            Audit audit,
            Clock clock) {
        this.appointments = appointments;
        this.items = items;
        this.customers = customers;
        this.professionals = professionals;
        this.payments = payments;
        this.refunds = refunds;
        this.redemptions = redemptions;
        this.occupancy = occupancy;
        this.settings = settings;
        this.availability = availability;
        this.notifications = notifications;
        this.loyalty = loyalty;
        this.audit = audit;
        this.clock = clock;
    }

    @Override
    public Set<String> actions() {
        return ACTIONS;
    }

    @Override
    public Map<String, Object> handle(String action, Payload p, String actor) {
        return change(p.str("id"), action.substring("appointment.".length()), p, actor, false);
    }

    // ---- leitura ----

    @Transactional
    public List<Map<String, Object>> allRows() {
        return rows(appointments.findAllByOrderByStartAtAsc());
    }

    /**
     * Linhas no formato do site: dados do agendamento, nome/telefone do cliente (ou do contato informado na reserva),
     * profissional, serviços contratados e {@code paid} = recebido − estornado + créditos de pacote usados.
     */
    @Transactional
    public List<Map<String, Object>> rows(List<Appointment> list) {
        if (list.isEmpty()) {
            return new ArrayList<>();
        }
        List<String> ids = list.stream().map(Appointment::getId).toList();
        Map<String, Customer> customerById = customers
                .findAllById(list.stream().map(Appointment::getCustomerId).collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(Customer::getId, c -> c));
        Map<String, String> professionalName = new HashMap<>();
        for (Professional p : professionals.findAll()) {
            professionalName.put(p.getId(), p.getName());
        }
        Map<String, List<AppointmentItem>> itemsByAppointment = items.findByAppointmentIdIn(ids).stream()
                .collect(Collectors.groupingBy(AppointmentItem::getAppointmentId));
        List<Payment> paymentList = payments.findByAppointmentIdIn(ids);
        Map<String, String> appointmentOfPayment = new HashMap<>();
        Map<String, Long> paid = new HashMap<>();
        for (Payment pay : paymentList) {
            appointmentOfPayment.put(pay.getId(), pay.getAppointmentId());
            paid.merge(pay.getAppointmentId(), (long) pay.getAmount(), Long::sum);
        }
        if (!paymentList.isEmpty()) {
            for (Refund r : refunds.findByPaymentIdIn(appointmentOfPayment.keySet())) {
                paid.merge(appointmentOfPayment.get(r.getPaymentId()), -(long) r.getAmount(), Long::sum);
            }
        }
        for (PackageRedemption r : redemptions.findByAppointmentIdIn(ids)) {
            paid.merge(r.getAppointmentId(), (long) r.getAmount(), Long::sum);
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (Appointment a : list) {
            Customer c = customerById.get(a.getCustomerId());
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", a.getId());
            row.put("professional_id", a.getProfessionalId());
            row.put("customer_id", a.getCustomerId());
            row.put("start_at", Rows.iso(a.getStartAt()));
            row.put("end_at", Rows.iso(a.getEndAt()));
            row.put("occupied_until", Rows.iso(a.getOccupiedUntil()));
            row.put("status", a.getStatus().value());
            row.put("attendance", a.getAttendance().value());
            row.put("total", a.getTotal());
            row.put("discount", a.getDiscount());
            row.put("notes", a.getNotes());
            row.put("source", a.getSource().value());
            row.put("token_expires", Rows.iso(a.getTokenExpires()));
            row.put("commission_basis_points", a.getCommissionBasisPoints());
            row.put("recurrence_id", a.getRecurrenceId());
            row.put("created_at", Rows.iso(a.getCreatedAt()));
            boolean hasContact = a.getContactName() != null;
            row.put("booking_contact", hasContact
                    ? Rows.of("name", a.getContactName(), "phone", nullToEmpty(a.getContactPhone()),
                            "email", nullToEmpty(a.getContactEmail()), "communication", a.isContactCommunication())
                    : Map.of());
            row.put("customer_name", hasContact && !a.getContactName().isBlank() ? a.getContactName() : c == null ? "" : c.getName());
            row.put("phone", hasContact && a.getContactPhone() != null && !a.getContactPhone().isBlank()
                    ? a.getContactPhone() : c == null ? "" : c.getPhone());
            row.put("professional_name", professionalName.get(a.getProfessionalId()));
            row.put("paid", paid.getOrDefault(a.getId(), 0L).intValue());
            List<Map<String, Object>> services = new ArrayList<>();
            for (AppointmentItem i : itemsByAppointment.getOrDefault(a.getId(), List.of())) {
                services.add(RowMapper.item(i));
            }
            row.put("services", services);
            out.add(row);
        }
        return out;
    }

    private static String nullToEmpty(String v) {
        return v == null ? "" : v;
    }

    // ---- mudanças ----

    @Transactional
    public Map<String, Object> change(String id, String action, Payload p, String actor, boolean viaLink) {
        Appointment a = appointments.findById(id).orElseThrow(() -> DomainException.notFound("Agendamento não encontrado."));
        BarbershopSettings s = settings.current();
        Instant now = clock.instant();
        List<AppointmentItem> services = items.findByAppointmentId(id);
        List<String> serviceNames = services.stream().map(AppointmentItem::getName).toList();
        String customerName = (String) rows(List.of(a)).get(0).get("customer_name");

        if (viaLink) {
            if ("confirm".equals(action) && !a.getStartAt().isAfter(now)) {
                throw new DomainException("Este horário já passou. Entre em contato com a barbearia.");
            }
            if (!VISITOR_ACTIONS.contains(action)) {
                throw DomainException.forbidden("Acesso não permitido.");
            }
            if (!"profile".equals(action) && !"confirm".equals(action)
                    && Duration.between(now, a.getStartAt()).toMillis() < s.getCancellationHours() * 3_600_000L) {
                throw new DomainException("Alterações exigem antecedência de " + s.getCancellationHours()
                        + " horas. Entre em contato com a barbearia.");
            }
        }

        Instant newStart = null;
        Instant previous = a.getStartAt();
        switch (action) {
            case "profile" -> profile(a, p, viaLink);
            case "notes" -> {
                a.setNotes(p.text("notes", 1000, ""));
                appointments.save(a);
            }
            case "reschedule" -> {
                newStart = p.instant("start");
                if (!AppointmentRules.canReschedule(a.getStatus(), a.getAttendance())) {
                    throw new DomainException("Este atendimento não pode ser remarcado.");
                }
                if (newStart.equals(a.getStartAt())) {
                    return Rows.ok();
                }
                reschedule(a, services, newStart, s);
            }
            case "confirm", "start", "complete", "cancel", "no_show" -> transition(a, services, action, now);
            default -> throw new DomainException("Esta ação não é permitida no estado atual.");
        }

        if ("reschedule".equals(action) || "cancel".equals(action)) {
            boolean cancel = "cancel".equals(action);
            notifications.emit(
                    cancel ? "booking_cancelled" : "booking_rescheduled",
                    id,
                    customerName,
                    serviceNames,
                    cancel ? a.getStartAt() : newStart,
                    cancel ? null : previous,
                    cancel && a.getStartAt().isAfter(now),
                    null);
        }
        audit.record("booking." + action, id, actor);
        return Rows.ok();
    }

    private void profile(Appointment a, Payload p, boolean viaLink) {
        String name = p.str("name", 2, 100);
        String phone = p.phone("phone");
        String email = p.email("email");
        boolean communication = p.bool("communication", false);
        if (viaLink) {
            a.setContactName(name);
            a.setContactPhone(phone);
            a.setContactEmail(email == null ? "" : email);
            a.setContactCommunication(communication);
            appointments.save(a);
            return;
        }
        Customer c = customers.findById(a.getCustomerId()).orElseThrow();
        if (!phone.equals(c.getPhone()) && customers.existsByPhoneAndIdNot(phone, c.getId())) {
            throw DomainException.conflict("Este telefone já está vinculado a outro cliente.");
        }
        c.setName(name);
        c.setPhone(phone);
        c.setEmail(email);
        c.setCommunication(communication);
        customers.save(c);
    }

    private void reschedule(Appointment a, List<AppointmentItem> services, Instant start, BarbershopSettings s) {
        LocalDate date = TimeUtil.dayKey(start, TimeUtil.zone(s.getTimezone()));
        List<String> ids = services.stream().map(AppointmentItem::getServiceId).toList();
        // Preserva duração e preço contratados; a disponibilidade usa os serviços ativos atuais.
        int duration = services.stream().mapToInt(AppointmentItem::getDuration).sum();
        int prep = services.stream().mapToInt(AppointmentItem::getPreparation).sum();
        int current = availability.selectedServices(ids).stream().mapToInt(v -> v.getDuration() + v.getPreparation()).sum();
        if (current != duration + prep) {
            throw new DomainException(
                    "A duração deste serviço foi alterada. Cancele e crie uma nova reserva para revisar as condições.");
        }
        if (!availability.slots(date, ids, a.getId(), a.getProfessionalId()).contains(start)) {
            throw DomainException.conflict("O novo horário não está disponível.");
        }
        Instant end = start.plus(Duration.ofMinutes(duration));
        Instant until = end.plus(Duration.ofMinutes(prep));
        availability.assertFree(a.getProfessionalId(), start, until, a.getId());
        a.setStartAt(start);
        a.setEndAt(end);
        a.setOccupiedUntil(until);
        appointments.save(a);
        ScheduleOccupancy o = occupancy.findByAppointmentId(a.getId()).orElseThrow();
        o.setStartAt(start);
        o.setEndAt(until);
        occupancy.save(o);
    }

    private void transition(Appointment a, List<AppointmentItem> services, String action, Instant now) {
        AppointmentRules.State next = AppointmentRules.transition(action, a.getStatus(), a.getAttendance());
        a.setStatus(next.status());
        a.setAttendance(next.attendance());
        appointments.save(a);
        if ("cancel".equals(action) || "no_show".equals(action)) {
            occupancy.deleteByAppointmentId(a.getId());
            if ("no_show".equals(action) && a.getStartAt().isAfter(now)) {
                String customer = (String) rows(List.of(a)).get(0).get("customer_name");
                notifications.emit("slot_released", a.getId(), customer,
                        services.stream().map(AppointmentItem::getName).toList(), a.getStartAt(), null, false,
                        "released:" + a.getId());
            }
        }
        if ("complete".equals(action)) {
            loyalty.awardVisit(a);
        }
    }

    /** Estados em que o agendamento ainda pode receber ações do painel (usado por validações externas). */
    public static boolean isActive(Appointment a) {
        return a.getStatus() != AppointmentStatus.CANCELLED && a.getStatus() != AppointmentStatus.NO_SHOW
                && a.getAttendance() != Attendance.FINISHED;
    }
}
