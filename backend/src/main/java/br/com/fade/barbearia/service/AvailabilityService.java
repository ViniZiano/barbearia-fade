package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.CapacityCalculator;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Scheduling;
import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.BarbershopSettings;
import br.com.fade.barbearia.entity.BarberService;
import br.com.fade.barbearia.entity.Professional;
import br.com.fade.barbearia.entity.ScheduleOccupancy;
import br.com.fade.barbearia.entity.WeeklyHours;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.BarberServiceRepository;
import br.com.fade.barbearia.repository.ProfessionalRepository;
import br.com.fade.barbearia.repository.ScheduleOccupancyRepository;
import br.com.fade.barbearia.repository.WeeklyHoursRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Service;

/**
 * Horários livres e regras de ocupação. Reproduz {@code availability.ts}: expediente por profissional
 * (ou o padrão da barbearia), pausa, dias fechados, horizonte, antecedência mínima, duração + preparo
 * e bloqueios. O final de cada ocupação é exclusivo, então horários colados são válidos.
 */
@Service
public class AvailabilityService {
    static final String CONFLICT = "Existe uma reserva ou bloqueio neste período. Resolva o conflito antes de continuar.";

    private final SettingsService settings;
    private final ProfessionalRepository professionals;
    private final WeeklyHoursRepository weeklyHours;
    private final BarberServiceRepository services;
    private final ScheduleOccupancyRepository occupancy;
    private final AppointmentRepository appointments;
    private final Clock clock;

    public AvailabilityService(
            SettingsService settings,
            ProfessionalRepository professionals,
            WeeklyHoursRepository weeklyHours,
            BarberServiceRepository services,
            ScheduleOccupancyRepository occupancy,
            AppointmentRepository appointments,
            Clock clock) {
        this.settings = settings;
        this.professionals = professionals;
        this.weeklyHours = weeklyHours;
        this.services = services;
        this.occupancy = occupancy;
        this.appointments = appointments;
        this.clock = clock;
    }

    /** Regras do dia para o profissional: expediente próprio do dia da semana ou o padrão da barbearia. */
    public Scheduling.Rules rules(LocalDate date, String professionalId) {
        BarbershopSettings s = settings.current();
        ZoneId zone = TimeUtil.zone(s.getTimezone());
        int weekday = date.getDayOfWeek().getValue() % 7; // 0 = domingo, como no site
        Optional<WeeklyHours> custom = weeklyHours.findByProfessionalIdAndWeekday(professionalId, weekday);
        if (custom.isPresent()) {
            WeeklyHours h = custom.get();
            return new Scheduling.Rules(
                    zone, h.getOpening(), h.getClosing(), h.getBreakStart(), h.getBreakEnd(), h.isClosed(),
                    s.getSlotStep(), s.getMinNotice(), s.getHorizon());
        }
        return new Scheduling.Rules(
                zone, s.getOpening(), s.getClosing(), s.getBreakStart(), s.getBreakEnd(),
                settings.closedDays(s).contains(weekday), s.getSlotStep(), s.getMinNotice(), s.getHorizon());
    }

    /** Serviços ativos pedidos; repetidos ou inexistentes viram erro 400. */
    public List<BarberService> selectedServices(List<String> ids) {
        if (ids == null || ids.isEmpty() || new HashSet<>(ids).size() != ids.size()) {
            throw new DomainException("Selecione os serviços.");
        }
        List<BarberService> rows = services.findByActiveTrueAndIdIn(ids);
        if (rows.size() != ids.size()) {
            throw new DomainException("Um serviço não está mais disponível.");
        }
        return rows;
    }

    /**
     * Inícios livres no dia. Com {@code excludeAppointmentId} (remarcação), a própria reserva não conta como
     * ocupada e o profissional é o da reserva original.
     */
    public List<Instant> slots(
            LocalDate date, List<String> serviceIds, String excludeAppointmentId, String professionalId) {
        String professional = professionalId == null || professionalId.isBlank() ? "ph" : professionalId;
        if (excludeAppointmentId != null) {
            Optional<Appointment> original = appointments.findById(excludeAppointmentId);
            if (original.isPresent()) {
                professional = original.get().getProfessionalId();
            }
        }
        if (professionals.findByIdAndActiveTrue(professional).isEmpty()) {
            return List.of();
        }
        List<BarberService> chosen = selectedServices(serviceIds);
        int block = chosen.stream().mapToInt(s -> s.getDuration() + s.getPreparation()).sum();
        Scheduling.Rules rules = rules(date, professional);
        List<Scheduling.Interval> busy = busyIntervals(professional, date, rules.zone(), excludeAppointmentId);
        return Scheduling.availableSlots(date, rules, block, busy, clock.instant());
    }

    private List<Scheduling.Interval> busyIntervals(
            String professionalId, LocalDate date, ZoneId zone, String excludeAppointmentId) {
        Instant from = TimeUtil.startOfDay(date, zone);
        Instant to = TimeUtil.startOfDay(date.plusDays(1), zone);
        List<Scheduling.Interval> out = new ArrayList<>();
        for (ScheduleOccupancy o : occupancy.findByProfessionalIdAndStartAtBeforeAndEndAtAfter(professionalId, to, from)) {
            if (excludeAppointmentId == null || !excludeAppointmentId.equals(o.getAppointmentId())) {
                out.add(new Scheduling.Interval(o.getStartAt(), o.getEndAt()));
            }
        }
        return out;
    }

    /**
     * Defesa em profundidade contra sobreposição (o PostgreSQL do site usa uma restrição de exclusão; aqui a
     * trava da linha de configurações serializa as operações e esta verificação confirma antes de gravar).
     */
    public void assertFree(String professionalId, Instant start, Instant end, String exceptAppointmentId) {
        for (ScheduleOccupancy o : occupancy.findByProfessionalIdAndStartAtBeforeAndEndAtAfter(professionalId, end, start)) {
            if (exceptAppointmentId == null || !exceptAppointmentId.equals(o.getAppointmentId())) {
                throw DomainException.conflict(CONFLICT);
            }
        }
    }

    /** Capacidade do dia somada para toda a equipe ativa (ocupação, minutos livres e encaixes possíveis). */
    public CapacityCalculator.Capacity teamCapacity(LocalDate day) {
        List<CapacityCalculator.Capacity> each = new ArrayList<>();
        Instant now = clock.instant();
        BarberService base = services.findByActiveTrueOrderByPriceAsc().stream()
                .min(Comparator.comparing((BarberService s) -> !"Corte".equals(s.getCategory()))
                        .thenComparingInt(BarberService::getDuration))
                .orElse(null);
        for (Professional p : professionals.findByActiveTrueOrderByNameAsc()) {
            Scheduling.Rules rules = rules(day, p.getId());
            Instant from = TimeUtil.startOfDay(day, rules.zone());
            Instant to = TimeUtil.startOfDay(day.plusDays(1), rules.zone());
            List<CapacityCalculator.Occupancy> rows = new ArrayList<>();
            for (ScheduleOccupancy o : occupancy.findByProfessionalIdAndStartAtBeforeAndEndAtAfter(p.getId(), to, from)) {
                rows.add(new CapacityCalculator.Occupancy(o.getStartAt(), o.getEndAt(), o.getAppointmentId() != null));
            }
            int freeSlots = 0;
            if (base != null) {
                List<Instant> slots = slots(day, List.of(base.getId()), null, p.getId());
                freeSlots = Scheduling.countNonOverlapping(slots, base.getDuration() + base.getPreparation());
            }
            each.add(CapacityCalculator.compute(day, rules, rows, now, freeSlots, base == null ? "" : base.getName()));
        }
        return CapacityCalculator.team(each);
    }
}
