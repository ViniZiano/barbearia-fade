package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.domain.ContactChannel;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.Phones;
import br.com.fade.barbearia.domain.RetentionMath;
import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.AppointmentItem;
import br.com.fade.barbearia.entity.BarbershopSettings;
import br.com.fade.barbearia.entity.ContactHistory;
import br.com.fade.barbearia.entity.Customer;
import br.com.fade.barbearia.entity.CustomerPreference;
import br.com.fade.barbearia.entity.Notification;
import br.com.fade.barbearia.entity.OutboundMessage;
import br.com.fade.barbearia.domain.MessageStatus;
import br.com.fade.barbearia.repository.AppointmentItemRepository;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.ContactHistoryRepository;
import br.com.fade.barbearia.repository.CustomerPreferenceRepository;
import br.com.fade.barbearia.repository.CustomerRepository;
import br.com.fade.barbearia.repository.LoyaltyRepository;
import br.com.fade.barbearia.repository.NotificationRepository;
import br.com.fade.barbearia.repository.OutboundMessageRepository;
import br.com.fade.barbearia.repository.ReminderLinkRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Clientes: cadastro, ficha (histórico de cortes, preferências e frequência), contato com consentimento,
 * recorrência de atendimentos e anonimização (LGPD). O telefone é a identidade do cliente.
 */
@Service
public class CustomerService implements ActionHandler {
    private static final Set<String> ACTIONS =
            Set.of("customer", "customer.update", "customer.anonymize", "growth.preferences", "growth.contact", "growth.recurrence");

    private final CustomerRepository customers;
    private final AppointmentRepository appointments;
    private final AppointmentItemRepository items;
    private final CustomerPreferenceRepository preferences;
    private final ContactHistoryRepository contacts;
    private final LoyaltyRepository loyalty;
    private final NotificationRepository notifications;
    private final OutboundMessageRepository messages;
    private final ReminderLinkRepository reminderLinks;
    private final SettingsService settings;
    private final AppointmentService appointmentService;
    private final BookingService booking;
    private final Audit audit;
    private final Json json;
    private final Clock clock;

    public CustomerService(
            CustomerRepository customers,
            AppointmentRepository appointments,
            AppointmentItemRepository items,
            CustomerPreferenceRepository preferences,
            ContactHistoryRepository contacts,
            LoyaltyRepository loyalty,
            NotificationRepository notifications,
            OutboundMessageRepository messages,
            ReminderLinkRepository reminderLinks,
            SettingsService settings,
            AppointmentService appointmentService,
            BookingService booking,
            Audit audit,
            Json json,
            Clock clock) {
        this.customers = customers;
        this.appointments = appointments;
        this.items = items;
        this.preferences = preferences;
        this.contacts = contacts;
        this.loyalty = loyalty;
        this.notifications = notifications;
        this.messages = messages;
        this.reminderLinks = reminderLinks;
        this.settings = settings;
        this.appointmentService = appointmentService;
        this.booking = booking;
        this.audit = audit;
        this.json = json;
        this.clock = clock;
    }

    @Override
    public Set<String> actions() {
        return ACTIONS;
    }

    @Override
    public Map<String, Object> handle(String action, Payload p, String actor) {
        return switch (action) {
            case "customer" -> {
                Customer c = upsert(p.str("name", 2, 100), p.phone("phone"), p.email("email"), p.text("notes", 1000, ""),
                        p.bool("communication", false));
                audit.record("customer.created", c.getId(), actor);
                yield RowMapper.customer(c);
            }
            case "customer.update" -> update(p, actor);
            case "customer.anonymize" -> anonymize(p, actor);
            case "growth.preferences" -> savePreferences(p, actor);
            case "growth.contact" -> registerContact(p, actor);
            case "growth.recurrence" -> recurrence(p, actor);
            default -> throw DomainException.notFound("Ação desconhecida.");
        };
    }

    /**
     * Cria o cliente pelo telefone ou devolve o existente sem alterá-lo (como o {@code ON CONFLICT(phone)} do site:
     * um visitante nunca sobrescreve dados de um cliente já cadastrado).
     */
    public Customer upsert(String name, String phone, String email, String notes, boolean communication) {
        return booking.upsertCustomer(name, phone, email, notes, communication);
    }

    private Map<String, Object> update(Payload p, String actor) {
        String id = p.str("id");
        Customer c = customers.findById(id).orElseThrow(() -> DomainException.notFound("Cliente não encontrado."));
        String phone = p.phone("phone");
        if (customers.existsByPhoneAndIdNot(phone, id)) {
            throw DomainException.conflict("Este telefone já está vinculado a outro cliente.");
        }
        c.setName(p.str("name", 2, 100));
        c.setPhone(phone);
        c.setEmail(p.email("email"));
        c.setNotes(p.text("notes", 1000, ""));
        c.setCommunication(p.bool("communication", false));
        customers.save(c);
        audit.record("customer.updated", id, actor);
        return Rows.ok();
    }

    /** Remove dados pessoais mantendo o histórico financeiro e de agenda (sem identificação). */
    private Map<String, Object> anonymize(Payload p, String actor) {
        String id = p.str("id");
        if (!"ANONIMIZAR".equals(p.str("confirmation"))) {
            throw new DomainException("Confirmação inválida.");
        }
        Customer c = customers.findById(id).orElseThrow(() -> DomainException.notFound("Cliente não encontrado."));
        if (appointments.existsByCustomerIdAndStatusIn(id, EnumSet.of(AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED))) {
            throw new DomainException("Resolva as reservas abertas antes de anonimizar este cliente.");
        }
        Instant now = clock.instant();
        c.setName("Cliente anonimizado");
        c.setPhone("removed-" + Hashing.newId());
        c.setEmail(null);
        c.setNotes("");
        c.setCommunication(false);
        customers.save(c);
        for (Appointment a : appointments.findByCustomerId(id)) {
            a.setTokenExpires(now);
            a.setNotes("");
            a.setContactName(null);
            a.setContactPhone(null);
            a.setContactEmail(null);
            a.setContactCommunication(false);
            appointments.save(a);
            for (Notification n : notifications.findByAppointmentId(a.getId())) {
                n.setDetail("");
                notifications.save(n);
            }
            for (OutboundMessage m : messages.findByAppointmentId(a.getId())) {
                m.setDestination("");
                m.setBody("");
                m.setPayload("{}");
                if (m.getStatus() == MessageStatus.QUEUED || m.getStatus() == MessageStatus.FAILED) {
                    m.setStatus(MessageStatus.CANCELLED);
                }
                messages.save(m);
            }
            reminderLinks.deleteByAppointmentId(a.getId());
        }
        preferences.findById(id).ifPresent(preferences::delete);
        contacts.deleteByCustomerId(id);
        audit.record("customer.anonymized", id, actor);
        return Rows.ok();
    }

    private Map<String, Object> savePreferences(Payload p, String actor) {
        String customerId = p.str("customerId");
        customers.findById(customerId).orElseThrow(() -> DomainException.notFound("Cliente não encontrado."));
        CustomerPreference pref = preferences.findById(customerId).orElseGet(() -> {
            CustomerPreference n = new CustomerPreference();
            n.setCustomerId(customerId);
            return n;
        });
        pref.setClipper(p.text("clipper", 100, ""));
        pref.setFinish(p.text("finish", 200, ""));
        pref.setPreferences(p.text("preferences", 2000, ""));
        pref.setUpdatedAt(clock.instant());
        preferences.save(pref);
        audit.record("customer.preferences_saved", customerId, actor);
        return Rows.ok();
    }

    private Map<String, Object> registerContact(Payload p, String actor) {
        String customerId = p.str("customerId");
        ContactChannel channel = p.enumValue("channel", ContactChannel::fromValue);
        String note = p.str("note", 3, 500);
        Customer c = customers.findById(customerId).orElseThrow(() -> DomainException.notFound("Cliente não encontrado."));
        if (!c.isCommunication()) {
            throw new DomainException("Este cliente não autorizou contato sobre novidades e retorno.");
        }
        ContactHistory h = new ContactHistory();
        h.setId(Hashing.newId());
        h.setCustomerId(customerId);
        h.setChannel(channel);
        h.setNote(note);
        h.setUserId(actor);
        h.setCreatedAt(clock.instant());
        contacts.save(h);
        audit.record("customer.contacted", customerId, actor);
        return Rows.ok();
    }

    /** Série de atendimentos a cada N dias, no mesmo horário local; cada um passa pelas regras normais de reserva. */
    private Map<String, Object> recurrence(Payload p, String actor) {
        String customerId = p.str("customerId");
        List<String> serviceIds = p.strings("serviceIds", 1, 8);
        String professionalId = p.str("professionalId");
        Instant start = p.instant("start");
        int intervalDays = p.integer("intervalDays", 7, 60);
        int count = p.integer("count", 2, 12);
        String key = p.str("key", 16, 100);
        String fingerprint = Hashing.sha256(customerId + "|" + serviceIds + "|" + professionalId + "|" + start + "|"
                + intervalDays + "|" + count + "|" + key);
        Map<String, Object> prior = booking.idempotent("recurrence:" + key, fingerprint);
        if (prior != null) {
            return prior;
        }
        Customer c = customers.findById(customerId).orElseThrow(() -> DomainException.notFound("Cliente não encontrado."));
        BarbershopSettings s = settings.current();
        ZoneId zone = TimeUtil.zone(s.getTimezone());
        LocalDate date = TimeUtil.dayKey(start, zone);
        int minutes = TimeUtil.minuteOfDay(start, zone);
        String recurrenceId = Hashing.newId();
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            Instant at = TimeUtil.localInstant(date.plusDays((long) i * intervalDays), minutes, zone);
            Map<String, Object> body = new HashMap<>();
            body.put("name", c.getName());
            body.put("phone", c.getPhone());
            body.put("email", c.getEmail() == null ? "" : c.getEmail());
            body.put("notes", c.getNotes());
            body.put("communication", c.isCommunication());
            body.put("serviceIds", serviceIds);
            body.put("professionalId", professionalId);
            body.put("start", at.toString());
            body.put("source", "manual");
            body.put("key", key + ":" + i);
            Map<String, Object> r = booking.bookInTransaction(Payload.of(json.mapper().valueToTree(body)), actor);
            String appointmentId = (String) r.get("id");
            Appointment a = appointments.findById(appointmentId).orElseThrow();
            if (a.getRecurrenceId() == null) {
                a.setRecurrenceId(recurrenceId);
                appointments.save(a);
            }
            ids.add(appointmentId);
        }
        audit.record("recurrence.created", ids.get(0), actor, Map.of("count", count, "intervalDays", intervalDays));
        Map<String, Object> result = Rows.of("ok", true, "ids", ids);
        booking.rememberIdempotent("recurrence:" + key, fingerprint, result);
        return result;
    }

    // ---- consultas ----

    /** Preferências e últimos contatos (formato de {@code preferenceData} do site). */
    @Transactional
    public Map<String, Object> preferenceData(String customerId) {
        customers.findById(customerId).orElseThrow(() -> DomainException.notFound("Cliente não encontrado."));
        List<Map<String, Object>> history = new ArrayList<>();
        for (ContactHistory h : contacts.findTop10ByCustomerIdOrderByCreatedAtDesc(customerId)) {
            history.add(RowMapper.contact(h));
        }
        return Rows.of(
                "preferences", RowMapper.preference(preferences.findById(customerId).orElse(null)),
                "contacts", history);
    }

    /** Lista para a busca do painel: dados do cliente, visitas concluídas e última visita. */
    @Transactional
    public List<Map<String, Object>> list(String query) {
        List<Customer> found = query == null || query.isBlank()
                ? customers.findAllByOrderByNameAsc()
                : customers.search(query.trim(), Phones.normalize(query));
        Map<String, AppointmentRepository.VisitAggregate> visits = new HashMap<>();
        for (AppointmentRepository.VisitAggregate v : appointments.visitAggregates(AppointmentStatus.COMPLETED)) {
            visits.put(v.getCustomerId(), v);
        }
        ZoneId zone = settings.zone();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Customer c : found) {
            Map<String, Object> row = new java.util.LinkedHashMap<>(RowMapper.customer(c));
            AppointmentRepository.VisitAggregate v = visits.get(c.getId());
            row.put("visits", v == null ? 0 : v.getVisits());
            row.put("last_visit", v == null ? null : TimeUtil.dayKey(v.getLastVisit(), zone).toString());
            out.add(row);
        }
        return out;
    }

    /** Ficha completa: dados, preferências, histórico de atendimentos com serviços, frequência e fidelidade. */
    @Transactional
    public Map<String, Object> record(String customerId) {
        Customer c = customers.findById(customerId).orElseThrow(() -> DomainException.notFound("Cliente não encontrado."));
        List<Appointment> all = appointments.findByCustomerIdOrderByStartAtDesc(customerId);
        List<Map<String, Object>> rows = appointmentService.rows(all);
        ZoneId zone = settings.zone();
        List<LocalDate> doneDays = new ArrayList<>();
        long spent = 0;
        Map<String, Integer> serviceCount = new HashMap<>();
        for (Appointment a : all) {
            if (a.getStatus() == AppointmentStatus.COMPLETED) {
                doneDays.add(TimeUtil.dayKey(a.getStartAt(), zone));
            }
        }
        for (Map<String, Object> r : rows) {
            if ("completed".equals(r.get("status"))) {
                spent += ((Number) r.get("total")).longValue() - ((Number) r.get("discount")).longValue();
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> services = (List<Map<String, Object>>) r.get("services");
                for (Map<String, Object> s : services) {
                    serviceCount.merge((String) s.get("name"), 1, Integer::sum);
                }
            }
        }
        RetentionMath.Frequency f = RetentionMath.frequency(doneDays);
        List<Map<String, Object>> favorites = new ArrayList<>();
        serviceCount.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .limit(5)
                .forEach(e -> favorites.add(Rows.of("name", e.getKey(), "count", e.getValue())));
        BarbershopSettings s = settings.current();
        int redeemed = 0;
        int visitPoints = 0;
        for (var t : loyalty.findByCustomerId(customerId)) {
            if (t.getKind() == br.com.fade.barbearia.domain.LoyaltyKind.REDEMPTION) {
                redeemed++;
            } else {
                visitPoints++;
            }
        }
        Map<String, Object> loyaltyView = null;
        if (s.getLoyaltyVisits() > 0) {
            var b = br.com.fade.barbearia.domain.LoyaltyMath.balance(visitPoints, redeemed, s.getLoyaltyVisits());
            loyaltyView = Rows.of("visits", b.visits(), "redeemed", b.redeemed(), "available", b.available(),
                    "redeemable", b.redeemable(), "visits_per_reward", s.getLoyaltyVisits(), "benefit", s.getLoyaltyBenefit());
        }
        Map<String, Object> frequency = Rows.of(
                "visits", f.visits(),
                "last_visit", Rows.date(f.lastVisit()),
                "average_interval_days", f.averageIntervalDays(),
                "expected_next_visit", Rows.date(f.expectedNextVisit()),
                "days_since_last_visit", f.lastVisit() == null ? null : RetentionMath.daysSince(f.lastVisit(), settings.today()));
        return Rows.of(
                "customer", RowMapper.customer(c),
                "preferences", RowMapper.preference(preferences.findById(customerId).orElse(null)),
                "contacts", contacts.findTop10ByCustomerIdOrderByCreatedAtDesc(customerId).stream().map(RowMapper::contact).toList(),
                "appointments", rows,
                "frequency", frequency,
                "total_spent", spent,
                "favorite_services", favorites,
                "loyalty", loyaltyView);
    }

    /** CSV individual do cliente (dados e histórico de atendimentos). */
    @Transactional
    public String exportCsv(String customerId) {
        Customer c = customers.findById(customerId).orElseThrow(() -> DomainException.notFound("Cliente não encontrado."));
        StringBuilder sb = new StringBuilder("﻿");
        sb.append(br.com.fade.barbearia.domain.Csv.row(List.of("Nome", "Telefone", "E-mail", "Observações", "Contato autorizado")));
        sb.append(br.com.fade.barbearia.domain.Csv.row(List.of(c.getName(), c.getPhone(), c.getEmail() == null ? "" : c.getEmail(),
                c.getNotes(), c.isCommunication() ? "sim" : "não")));
        sb.append(br.com.fade.barbearia.domain.Csv.row(List.of("Data", "Situação", "Serviços", "Total", "Desconto", "Pago")));
        ZoneId zone = settings.zone();
        List<Appointment> list = new ArrayList<>(appointments.findByCustomerIdOrderByStartAtDesc(customerId));
        list.sort(Comparator.comparing(Appointment::getStartAt));
        for (Map<String, Object> r : appointmentService.rows(list)) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> services = (List<Map<String, Object>>) r.get("services");
            String names = String.join(" + ", services.stream().map(s -> (String) s.get("name")).toList());
            Instant start = Instant.parse((String) r.get("start_at"));
            sb.append(br.com.fade.barbearia.domain.Csv.row(List.of(
                    TimeUtil.dayKey(start, zone).toString(), r.get("status"), names,
                    br.com.fade.barbearia.domain.Csv.cents(((Number) r.get("total")).longValue()),
                    br.com.fade.barbearia.domain.Csv.cents(((Number) r.get("discount")).longValue()),
                    br.com.fade.barbearia.domain.Csv.cents(((Number) r.get("paid")).longValue()))));
        }
        return sb.toString();
    }

    List<AppointmentItem> itemsOf(String appointmentId) {
        return items.findByAppointmentId(appointmentId);
    }
}
