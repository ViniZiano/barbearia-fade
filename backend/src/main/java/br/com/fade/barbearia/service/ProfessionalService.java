package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.domain.CommissionMath;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.Scheduling;
import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.Customer;
import br.com.fade.barbearia.entity.PackagePurchase;
import br.com.fade.barbearia.entity.PackageRedemption;
import br.com.fade.barbearia.entity.Payment;
import br.com.fade.barbearia.entity.Professional;
import br.com.fade.barbearia.entity.Refund;
import br.com.fade.barbearia.entity.WeeklyHours;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.CustomerRepository;
import br.com.fade.barbearia.repository.PackagePurchaseRepository;
import br.com.fade.barbearia.repository.PackageRedemptionRepository;
import br.com.fade.barbearia.repository.PaymentRepository;
import br.com.fade.barbearia.repository.ProfessionalRepository;
import br.com.fade.barbearia.repository.RefundRepository;
import br.com.fade.barbearia.repository.WeeklyHoursRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Barbeiros: cadastro (comissão em %), expediente semanal individual e acompanhamento de comissões.
 * A comissão de cada atendimento é copiada para a reserva no momento do agendamento, então mudar o
 * percentual depois não reescreve o passado.
 */
@Service
public class ProfessionalService implements ActionHandler {
    private static final Set<String> ACTIONS = Set.of("growth.professional", "growth.hours");
    private static final EnumSet<AppointmentStatus> OPEN = EnumSet.of(AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED);

    private final ProfessionalRepository professionals;
    private final WeeklyHoursRepository weeklyHours;
    private final AppointmentRepository appointments;
    private final PaymentRepository payments;
    private final RefundRepository refunds;
    private final PackageRedemptionRepository redemptions;
    private final PackagePurchaseRepository purchases;
    private final CustomerRepository customers;
    private final SettingsService settings;
    private final AvailabilityService availability;
    private final Audit audit;
    private final Clock clock;

    public ProfessionalService(
            ProfessionalRepository professionals,
            WeeklyHoursRepository weeklyHours,
            AppointmentRepository appointments,
            PaymentRepository payments,
            RefundRepository refunds,
            PackageRedemptionRepository redemptions,
            PackagePurchaseRepository purchases,
            CustomerRepository customers,
            SettingsService settings,
            AvailabilityService availability,
            Audit audit,
            Clock clock) {
        this.professionals = professionals;
        this.weeklyHours = weeklyHours;
        this.appointments = appointments;
        this.payments = payments;
        this.refunds = refunds;
        this.redemptions = redemptions;
        this.purchases = purchases;
        this.customers = customers;
        this.settings = settings;
        this.availability = availability;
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
            case "growth.professional" -> saveProfessional(p, actor);
            case "growth.hours" -> saveHours(p, actor);
            default -> throw DomainException.notFound("Ação não encontrada.");
        };
    }

    private Map<String, Object> saveProfessional(Payload p, String actor) {
        String id = p.has("id") ? p.str("id", 1, 100) : Hashing.newId();
        String name = p.str("name", 2, 100);
        String specialty = p.text("specialty", 100, "");
        boolean active = p.bool("active");
        double commission = p.decimal("commission", 0, 100);
        if ("ph".equals(id) && !active) {
            throw new DomainException("O profissional principal deve permanecer ativo.");
        }
        if (!active && !appointments
                .findByProfessionalIdAndStatusInAndStartAtAfter(id, OPEN, clock.instant())
                .isEmpty()) {
            throw new DomainException("Resolva os agendamentos futuros antes de desativar este profissional.");
        }
        Professional pro = professionals.findById(id).orElseGet(() -> {
            Professional n = new Professional();
            n.setId(id);
            return n;
        });
        pro.setName(name);
        pro.setSpecialty(specialty);
        pro.setActive(active);
        pro.setCommissionBasisPoints(CommissionMath.toBasisPoints(commission));
        professionals.save(pro);
        if ("ph".equals(id)) {
            settings.setProfessionalName(name);
        }
        audit.record("professional.saved", id, actor);
        return Rows.ok();
    }

    /** Expediente semanal completo (7 dias). Recusa se algum atendimento futuro deixar de caber. */
    private Map<String, Object> saveHours(Payload p, String actor) {
        String professionalId = p.str("professionalId");
        professionals.findById(professionalId).orElseThrow(() -> DomainException.notFound("Profissional não encontrado."));
        List<Payload> days = p.objects("days", 7, 7);
        java.util.Set<Integer> seen = new java.util.HashSet<>();
        for (Payload d : days) {
            int weekday = d.integer("weekday", 0, 6);
            int opening = d.integer("opening", 0, 1439);
            int closing = d.integer("closing", 1, 1440);
            int breakStart = d.integer("break_start", 0, 1440);
            int breakEnd = d.integer("break_end", 0, 1440);
            if (closing <= opening || breakEnd < breakStart) {
                throw new DomainException("Revise o expediente e a pausa.");
            }
            if (!seen.add(weekday)) {
                throw new DomainException("Revise o campo \"days\".");
            }
            WeeklyHours h = weeklyHours.findByProfessionalIdAndWeekday(professionalId, weekday).orElseGet(() -> {
                WeeklyHours n = new WeeklyHours();
                n.setId(Hashing.newId());
                n.setProfessionalId(professionalId);
                n.setWeekday(weekday);
                return n;
            });
            h.setClosed(d.bool("closed"));
            h.setOpening(opening);
            h.setClosing(closing);
            h.setBreakStart(breakStart);
            h.setBreakEnd(breakEnd);
            weeklyHours.save(h);
        }
        ZoneId zone = settings.zone();
        for (Appointment a : appointments.findByProfessionalIdAndStatusInAndStartAtAfter(professionalId, OPEN, clock.instant())) {
            LocalDate date = TimeUtil.dayKey(a.getStartAt(), zone);
            Scheduling.Rules rules = availability.rules(date, professionalId);
            int from = TimeUtil.minuteOfDay(a.getStartAt(), zone);
            long end = from + java.time.Duration.between(a.getStartAt(), a.getOccupiedUntil()).toMinutes();
            if (rules.closed() || from < rules.opening() || end > rules.closing()
                    || (from < rules.breakEnd() && end > rules.breakStart())) {
                throw DomainException.conflict(
                        "O novo expediente conflita com um atendimento futuro. Remarque esse atendimento primeiro.");
            }
        }
        audit.record("hours.saved", professionalId, actor);
        return Rows.ok();
    }

    // ---- consultas ----

    @Transactional
    public List<Map<String, Object>> list() {
        List<Professional> all = new ArrayList<>(professionals.findAllByOrderByNameAsc());
        all.sort(Comparator.comparing((Professional x) -> !"ph".equals(x.getId())).thenComparing(Professional::getName));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Professional x : all) {
            out.add(RowMapper.professional(x));
        }
        return out;
    }

    @Transactional
    public List<Map<String, Object>> hours() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (WeeklyHours h : weeklyHours.findAllByOrderByProfessionalIdAscWeekdayAsc()) {
            out.add(RowMapper.hours(h));
        }
        return out;
    }

    /** Atendimentos concluídos no período com valor recebido líquido e valor de créditos de pacote. */
    @Transactional
    public List<Map<String, Object>> commissionRows(Instant from, Instant to, String professionalId) {
        List<Appointment> done = new ArrayList<>();
        for (Appointment a : appointments.findInRange(from, to)) {
            if (a.getStatus() == AppointmentStatus.COMPLETED
                    && (professionalId == null || professionalId.equals(a.getProfessionalId()))) {
                done.add(a);
            }
        }
        done.sort(Comparator.comparing(Appointment::getStartAt).reversed());
        if (done.isEmpty()) {
            return new ArrayList<>();
        }
        List<String> ids = done.stream().map(Appointment::getId).toList();
        Map<String, Long> received = new HashMap<>();
        Map<String, String> appointmentOfPayment = new HashMap<>();
        for (Payment pay : payments.findByAppointmentIdIn(ids)) {
            appointmentOfPayment.put(pay.getId(), pay.getAppointmentId());
            received.merge(pay.getAppointmentId(), (long) pay.getAmount(), Long::sum);
        }
        if (!appointmentOfPayment.isEmpty()) {
            for (Refund r : refunds.findByPaymentIdIn(appointmentOfPayment.keySet())) {
                received.merge(appointmentOfPayment.get(r.getPaymentId()), -(long) r.getAmount(), Long::sum);
            }
        }
        List<PackageRedemption> used = redemptions.findByAppointmentIdIn(ids);
        Map<String, PackagePurchase> purchaseById = purchases
                .findAllById(used.stream().map(PackageRedemption::getPurchaseId).collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(PackagePurchase::getId, x -> x));
        Map<String, Long> packageValue = new HashMap<>();
        for (PackageRedemption r : used) {
            PackagePurchase pp = purchaseById.get(r.getPurchaseId());
            if (pp != null) {
                packageValue.merge(r.getAppointmentId(), (long) CommissionMath.creditValue(pp.getAmount(), pp.getCredits()), Long::sum);
            }
        }
        Map<String, String> professionalName = new HashMap<>();
        for (Professional x : professionals.findAll()) {
            professionalName.put(x.getId(), x.getName());
        }
        Map<String, Customer> customerById = customers
                .findAllById(done.stream().map(Appointment::getCustomerId).collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(Customer::getId, c -> c));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Appointment a : done) {
            Customer c = customerById.get(a.getCustomerId());
            out.add(Rows.of(
                    "id", a.getId(),
                    "professional_id", a.getProfessionalId(),
                    "professional_name", professionalName.get(a.getProfessionalId()),
                    "customer_name", c == null ? "" : c.getName(),
                    "start_at", Rows.iso(a.getStartAt()),
                    "commission_basis_points", a.getCommissionBasisPoints(),
                    "received", Math.max(0, received.getOrDefault(a.getId(), 0L)),
                    "package_value", packageValue.getOrDefault(a.getId(), 0L)));
        }
        return out;
    }

    /** Comissões do mês (AAAA-MM): linhas por atendimento e total estimado por barbeiro. */
    @Transactional
    public Map<String, Object> monthCommissions(String professionalId, YearMonth month) {
        ZoneId zone = settings.zone();
        Instant from = TimeUtil.startOfDay(month.atDay(1), zone);
        Instant to = TimeUtil.startOfDay(month.plusMonths(1).atDay(1), zone);
        List<Map<String, Object>> rows = commissionRows(from, to, professionalId);
        Map<String, long[]> totals = new LinkedHashMap<>();
        for (Map<String, Object> r : rows) {
            long base = ((Number) r.get("received")).longValue() + ((Number) r.get("package_value")).longValue();
            long commission = CommissionMath.estimate(base, ((Number) r.get("commission_basis_points")).intValue());
            r.put("commission", commission);
            long[] t = totals.computeIfAbsent((String) r.get("professional_id"), k -> new long[3]);
            t[0]++;
            t[1] += base;
            t[2] += commission;
        }
        List<Map<String, Object>> byProfessional = new ArrayList<>();
        totals.forEach((id, t) -> byProfessional.add(Rows.of(
                "professional_id", id, "completed", t[0], "base", t[1], "commission", t[2])));
        return Rows.of("month", month.toString(), "appointments", rows, "by_professional", byProfessional);
    }
}
