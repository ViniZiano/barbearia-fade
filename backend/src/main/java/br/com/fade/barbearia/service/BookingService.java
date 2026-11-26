package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.domain.Attendance;
import br.com.fade.barbearia.domain.BookingSource;
import br.com.fade.barbearia.domain.DepositStatus;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.domain.WaitlistStatus;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.AppointmentItem;
import br.com.fade.barbearia.entity.BarberService;
import br.com.fade.barbearia.entity.BarbershopSettings;
import br.com.fade.barbearia.entity.Customer;
import br.com.fade.barbearia.entity.IdempotencyRecord;
import br.com.fade.barbearia.entity.Professional;
import br.com.fade.barbearia.entity.ScheduleOccupancy;
import br.com.fade.barbearia.entity.WaitlistEntry;
import br.com.fade.barbearia.repository.AppointmentItemRepository;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.CustomerRepository;
import br.com.fade.barbearia.repository.DepositOrderRepository;
import br.com.fade.barbearia.repository.IdempotencyRepository;
import br.com.fade.barbearia.repository.ProfessionalRepository;
import br.com.fade.barbearia.repository.ReminderLinkRepository;
import br.com.fade.barbearia.repository.ScheduleOccupancyRepository;
import br.com.fade.barbearia.repository.WaitlistRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Agendamento: criação (público ou manual), consulta e alteração pelo link pessoal e lista de espera.
 * Cada reserva é protegida por chave de idempotência (repetir a mesma requisição devolve o mesmo resultado)
 * e só é gravada se o horário continuar livre dentro da transação travada.
 */
@Service
public class BookingService {
    private static final long LINK_DAYS = 30;

    private final SettingsService settings;
    private final AvailabilityService availability;
    private final CustomerRepository customers;
    private final ProfessionalRepository professionals;
    private final AppointmentRepository appointments;
    private final AppointmentItemRepository items;
    private final ScheduleOccupancyRepository occupancy;
    private final IdempotencyRepository idempotency;
    private final ReminderLinkRepository reminderLinks;
    private final DepositOrderRepository deposits;
    private final WaitlistRepository waitlist;
    private final NotificationService notifications;
    private final AppointmentService appointmentService;
    private final Audit audit;
    private final Json json;
    private final Clock clock;

    public BookingService(
            SettingsService settings,
            AvailabilityService availability,
            CustomerRepository customers,
            ProfessionalRepository professionals,
            AppointmentRepository appointments,
            AppointmentItemRepository items,
            ScheduleOccupancyRepository occupancy,
            IdempotencyRepository idempotency,
            ReminderLinkRepository reminderLinks,
            DepositOrderRepository deposits,
            WaitlistRepository waitlist,
            NotificationService notifications,
            AppointmentService appointmentService,
            Audit audit,
            Json json,
            Clock clock) {
        this.settings = settings;
        this.availability = availability;
        this.customers = customers;
        this.professionals = professionals;
        this.appointments = appointments;
        this.items = items;
        this.occupancy = occupancy;
        this.idempotency = idempotency;
        this.reminderLinks = reminderLinks;
        this.deposits = deposits;
        this.waitlist = waitlist;
        this.notifications = notifications;
        this.appointmentService = appointmentService;
        this.audit = audit;
        this.json = json;
        this.clock = clock;
    }

    /** {@code POST /api/book}: abre transação, trava a agenda e agenda. */
    @Transactional
    public Map<String, Object> book(Payload p, String actor) {
        settings.lock();
        return bookInTransaction(p, actor);
    }

    /** Igual a {@link #book}, mas dentro da transação/trava do chamador. */
    @Transactional
    public Map<String, Object> bookInTransaction(Payload p, String actor) {
        String name = p.str("name", 2, 100);
        String phone = p.phone("phone");
        String email = p.email("email");
        String notes = p.text("notes", 1000, "");
        boolean communication = p.bool("communication", false);
        String professionalId = p.has("professionalId") ? p.str("professionalId", 1, 100) : "ph";
        List<String> serviceIds = p.strings("serviceIds", 1, 8);
        Instant start = p.instant("start");
        BookingSource requested = BookingSource.fromValue(p.text("source", 20, "public"));
        String key = p.str("key", 16, 100);

        String fingerprint = Hashing.sha256(String.join("|", name, phone, String.valueOf(email), notes,
                String.valueOf(communication), professionalId, String.join(",", serviceIds), start.toString(),
                requested.value(), key));
        Map<String, Object> existing = idempotent(key, fingerprint);
        if (existing != null) {
            return existing;
        }

        BarbershopSettings s = settings.current();
        List<BarberService> chosen = availability.selectedServices(serviceIds);
        LocalDate day = TimeUtil.dayKey(start, TimeUtil.zone(s.getTimezone()));
        if (!availability.slots(day, serviceIds, null, professionalId).contains(start)) {
            throw DomainException.conflict("Este horário acabou de ser reservado ou não está disponível. Escolha outro.");
        }
        Customer customer = upsertCustomer(name, phone, email, notes, communication);
        int duration = chosen.stream().mapToInt(BarberService::getDuration).sum();
        int prep = chosen.stream().mapToInt(BarberService::getPreparation).sum();
        int total = chosen.stream().mapToInt(BarberService::getPrice).sum();
        Instant end = start.plus(Duration.ofMinutes(duration));
        Instant until = end.plus(Duration.ofMinutes(prep));
        availability.assertFree(professionalId, start, until, null);

        String appointmentId = Hashing.newId();
        String token = Hashing.newToken();
        AppointmentStatus status = s.isRequireConfirmation() ? AppointmentStatus.PENDING : AppointmentStatus.CONFIRMED;
        BookingSource source = "visitor".equals(actor) ? BookingSource.PUBLIC : requested;
        Professional professional = professionals.findById(professionalId).orElseThrow();

        Appointment a = new Appointment();
        a.setId(appointmentId);
        a.setProfessionalId(professionalId);
        a.setCustomerId(customer.getId());
        a.setStartAt(start);
        a.setEndAt(end);
        a.setOccupiedUntil(until);
        a.setStatus(status);
        a.setAttendance(Attendance.NOT_STARTED);
        a.setTotal(total);
        a.setDiscount(0);
        a.setNotes("");
        a.setSource(source);
        a.setTokenHash(Hashing.sha256(token));
        a.setTokenExpires(start.plus(Duration.ofDays(LINK_DAYS)));
        a.setContactName(name);
        a.setContactPhone(phone);
        a.setContactEmail(email == null ? "" : email);
        a.setContactCommunication(communication);
        a.setCommissionBasisPoints(professional.getCommissionBasisPoints());
        a.setCreatedAt(clock.instant());
        appointments.save(a);

        for (BarberService v : chosen) {
            AppointmentItem item = new AppointmentItem();
            item.setId(Hashing.newId());
            item.setAppointmentId(appointmentId);
            item.setServiceId(v.getId());
            item.setName(v.getName());
            item.setPrice(v.getPrice());
            item.setDuration(v.getDuration());
            item.setPreparation(v.getPreparation());
            item.setCategory(v.getCategory());
            items.save(item);
        }
        ScheduleOccupancy o = new ScheduleOccupancy();
        o.setId(Hashing.newId());
        o.setProfessionalId(professionalId);
        o.setAppointmentId(appointmentId);
        o.setStartAt(start);
        o.setEndAt(until);
        occupancy.save(o);

        audit.record("booking.created", appointmentId, actor, Map.of("source", source.value()));
        List<String> names = chosen.stream().map(BarberService::getName).toList();
        notifications.emit(status == AppointmentStatus.PENDING ? "booking_pending" : "booking_created",
                appointmentId, name, names, start, null, false, "booking:" + appointmentId);

        Map<String, Object> result = Rows.of(
                "id", appointmentId,
                "token", token,
                "status", status.value(),
                "start", Rows.iso(start),
                "total", total,
                "duration", duration,
                "services", names);
        rememberIdempotent(key, fingerprint, result);
        return result;
    }

    /** Cliente pelo telefone; se já existir, é devolvido sem alteração (visitante não sobrescreve cadastro). */
    @Transactional
    public Customer upsertCustomer(String name, String phone, String email, String notes, boolean communication) {
        Optional<Customer> found = customers.findByPhone(phone);
        if (found.isPresent()) {
            return found.get();
        }
        Customer c = new Customer();
        c.setId(Hashing.newId());
        c.setName(name);
        c.setPhone(phone);
        c.setEmail(email);
        c.setNotes(notes == null ? "" : notes);
        c.setCommunication(communication);
        c.setCreatedAt(clock.instant());
        return customers.save(c);
    }

    /** Resposta anterior da mesma chave; {@code null} se for nova; 409 se a chave foi usada com outros dados. */
    @Transactional
    public Map<String, Object> idempotent(String key, String fingerprint) {
        Optional<IdempotencyRecord> found = idempotency.findById(key);
        if (found.isEmpty()) {
            return null;
        }
        if (!found.get().getFingerprint().equals(fingerprint)) {
            throw DomainException.conflict("Esta requisição já foi utilizada com outros dados.");
        }
        return json.readMap(found.get().getResponse());
    }

    @Transactional
    public void rememberIdempotent(String key, String fingerprint, Map<String, Object> response) {
        IdempotencyRecord r = new IdempotencyRecord();
        r.setRequestKey(key);
        r.setFingerprint(fingerprint);
        r.setResponse(json.write(response));
        r.setCreatedAt(clock.instant());
        idempotency.save(r);
    }

    // ---- link pessoal da reserva ----

    /** Reserva pelo token do link pessoal ou do lembrete (404 se inexistente ou expirado). */
    @Transactional
    public Appointment findByToken(String token) {
        if (token == null || token.length() < 32 || token.length() > 100) {
            throw DomainException.notFound("Link inválido ou expirado.");
        }
        String hash = Hashing.sha256(token);
        Instant now = clock.instant();
        Optional<Appointment> own = appointments.findByTokenHashAndTokenExpiresAfter(hash, now);
        if (own.isPresent()) {
            return own.get();
        }
        return reminderLinks
                .findByTokenHashAndExpiresAtAfter(hash, now)
                .flatMap(l -> appointments.findById(l.getAppointmentId()))
                .orElseThrow(() -> DomainException.notFound("Link inválido ou expirado."));
    }

    /** {@code GET /api/reservation?token=}: visão pública, restrita a esta reserva. */
    @Transactional
    public Map<String, Object> reservation(String token) {
        Appointment a = findByToken(token);
        Map<String, Object> own = appointmentService.rows(List.of(a)).get(0);
        @SuppressWarnings("unchecked")
        Map<String, Object> contact = (Map<String, Object>) own.get("booking_contact");
        boolean depositPaid = deposits.existsByAppointmentIdAndStatus(a.getId(), DepositStatus.PAID);
        Map<String, Object> visible = Rows.of(
                "id", own.get("id"),
                "customer_id", own.get("customer_id"),
                "start_at", own.get("start_at"),
                "end_at", own.get("end_at"),
                "status", own.get("status"),
                "attendance", own.get("attendance"),
                "professional_name", own.get("professional_name"),
                "professional_id", own.get("professional_id"),
                "total", own.get("total"),
                "discount", own.get("discount"),
                "paid", own.get("paid"),
                "deposit_paid", depositPaid,
                "services", own.get("services"));
        // O telefone informado por um visitante não comprova identidade: o link só dá acesso a esta reserva.
        List<Object> history = List.of(Rows.of(
                "id", own.get("id"),
                "start_at", own.get("start_at"),
                "status", own.get("status"),
                "services", own.get("services"),
                "total", own.get("total"),
                "paid", own.get("paid")));
        return Rows.of(
                "appointment", visible,
                "history", history,
                "customer", Rows.of(
                        "name", orDefault(contact.get("name"), "Cliente"),
                        "phone", orDefault(contact.get("phone"), ""),
                        "email", orDefault(contact.get("email"), ""),
                        "communication", Boolean.TRUE.equals(contact.get("communication"))));
    }

    private static Object orDefault(Object value, String def) {
        return value == null || String.valueOf(value).isBlank() ? def : value;
    }

    /** {@code POST /api/reservation}: ação do cliente pelo link (confirmar, remarcar, cancelar, corrigir contato). */
    @Transactional
    public Map<String, Object> changeViaLink(Payload p) {
        settings.lock();
        Appointment a = findByToken(p.str("token"));
        return appointmentService.change(a.getId(), p.str("action"), p, "reservation-link", true);
    }

    // ---- lista de espera ----

    /** {@code POST /api/waitlist}: entrada na lista de espera com consentimento explícito. */
    @Transactional
    public Map<String, Object> joinWaitlist(Payload p) {
        String name = p.str("name", 2, 100);
        String phone = p.phone("phone");
        String serviceId = p.str("serviceId");
        LocalDate date = p.date("date");
        int startMinute = p.integer("startMinute", 0, 1439);
        int endMinute = p.integer("endMinute", 1, 1440);
        if (!p.bool("consent")) {
            throw new DomainException("Revise o campo \"consent\".");
        }
        if (endMinute <= startMinute || date.isBefore(settings.today())) {
            throw new DomainException("Revise o período desejado.");
        }
        availability.selectedServices(List.of(serviceId));
        WaitlistEntry w = new WaitlistEntry();
        w.setId(Hashing.newId());
        w.setName(name);
        w.setPhone(phone);
        w.setServiceId(serviceId);
        w.setDesiredDate(date);
        w.setStartMinute(startMinute);
        w.setEndMinute(endMinute);
        w.setConsent(true);
        w.setStatus(WaitlistStatus.WAITING);
        w.setCreatedAt(clock.instant());
        waitlist.save(w);
        return Rows.ok();
    }

    /** Horários livres do dia para os serviços (formato do site: lista de ISO UTC). */
    public List<String> slots(LocalDate date, List<String> serviceIds, String excludeAppointmentId, String professionalId) {
        List<String> out = new ArrayList<>();
        for (Instant at : availability.slots(date, serviceIds, excludeAppointmentId, professionalId)) {
            out.add(Rows.iso(at));
        }
        return out;
    }

    ZoneId zone() {
        return settings.zone();
    }
}
