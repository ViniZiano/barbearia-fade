package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.WaitlistStatus;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.ScheduleBlock;
import br.com.fade.barbearia.entity.ScheduleOccupancy;
import br.com.fade.barbearia.entity.WaitlistEntry;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.ProfessionalRepository;
import br.com.fade.barbearia.repository.ReminderLinkRepository;
import br.com.fade.barbearia.repository.ScheduleBlockRepository;
import br.com.fade.barbearia.repository.ScheduleOccupancyRepository;
import br.com.fade.barbearia.repository.WaitlistRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;

/**
 * Ações de agenda do painel: bloqueios de horário, novo link da reserva, desconto auditado e
 * resolução da lista de espera.
 */
@Service
public class ScheduleService implements ActionHandler {
    private static final Set<String> ACTIONS = Set.of("block", "unblock", "token.rotate", "discount", "waitlist.resolve");

    private final ScheduleBlockRepository blocks;
    private final ScheduleOccupancyRepository occupancy;
    private final AppointmentRepository appointments;
    private final ProfessionalRepository professionals;
    private final ReminderLinkRepository reminderLinks;
    private final WaitlistRepository waitlist;
    private final AppointmentService appointmentService;
    private final AvailabilityService availability;
    private final Audit audit;
    private final Clock clock;

    public ScheduleService(
            ScheduleBlockRepository blocks,
            ScheduleOccupancyRepository occupancy,
            AppointmentRepository appointments,
            ProfessionalRepository professionals,
            ReminderLinkRepository reminderLinks,
            WaitlistRepository waitlist,
            AppointmentService appointmentService,
            AvailabilityService availability,
            Audit audit,
            Clock clock) {
        this.blocks = blocks;
        this.occupancy = occupancy;
        this.appointments = appointments;
        this.professionals = professionals;
        this.reminderLinks = reminderLinks;
        this.waitlist = waitlist;
        this.appointmentService = appointmentService;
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
            case "block" -> block(p, actor);
            case "unblock" -> unblock(p, actor);
            case "token.rotate" -> rotate(p, actor);
            case "discount" -> discount(p, actor);
            case "waitlist.resolve" -> resolve(p, actor);
            default -> throw DomainException.notFound("Ação desconhecida.");
        };
    }

    /** Bloqueia o período para um profissional; conflito com reserva existente é recusado (409). */
    private Map<String, Object> block(Payload p, String actor) {
        Instant start = p.instant("start");
        Instant end = p.instant("end");
        String reason = p.str("reason", 2, 200);
        String professionalId = p.has("professionalId") ? p.str("professionalId", 1, 100) : "ph";
        if (!end.isAfter(start)) {
            throw new DomainException("O fim deve ser posterior ao início.");
        }
        if (professionals.findById(professionalId).isEmpty()) {
            throw DomainException.notFound("Profissional não encontrado.");
        }
        availability.assertFree(professionalId, start, end, null);
        ScheduleBlock b = new ScheduleBlock();
        b.setId(Hashing.newId());
        b.setProfessionalId(professionalId);
        b.setStartAt(start);
        b.setEndAt(end);
        b.setReason(reason);
        blocks.save(b);
        ScheduleOccupancy o = new ScheduleOccupancy();
        o.setId(Hashing.newId());
        o.setProfessionalId(professionalId);
        o.setBlockId(b.getId());
        o.setStartAt(start);
        o.setEndAt(end);
        occupancy.save(o);
        audit.record("block.created", b.getId(), actor);
        return Rows.ok();
    }

    private Map<String, Object> unblock(Payload p, String actor) {
        String id = p.str("id");
        occupancy.deleteByBlockId(id);
        blocks.findById(id).ifPresent(blocks::delete);
        audit.record("block.deleted", id, actor);
        return Rows.ok();
    }

    /** Gera um novo link pessoal e invalida o anterior (e os links de lembrete). */
    private Map<String, Object> rotate(Payload p, String actor) {
        String id = p.str("id");
        Appointment a = appointments.findById(id).orElseThrow(() -> DomainException.notFound("Reserva não encontrada."));
        Instant now = clock.instant();
        String token = Hashing.newToken();
        a.setTokenHash(Hashing.sha256(token));
        a.setTokenExpires((a.getStartAt().isAfter(now) ? a.getStartAt() : now).plus(Duration.ofDays(30)));
        appointments.save(a);
        reminderLinks.deleteByAppointmentId(id);
        audit.record("reservation.link_rotated", id, actor);
        return Rows.of("token", token);
    }

    /** Desconto em centavos com motivo obrigatório; nunca deixa o total abaixo do que já foi pago. */
    private Map<String, Object> discount(Payload p, String actor) {
        String id = p.str("id");
        int discount = p.integer("discount", 0, Integer.MAX_VALUE);
        String reason = p.str("reason", 3, 300);
        Appointment a = appointments.findById(id).orElse(null);
        if (a == null || a.getStatus() == AppointmentStatus.CANCELLED || a.getStatus() == AppointmentStatus.NO_SHOW) {
            throw new DomainException("Reserva inválida.");
        }
        int paid = ((Number) appointmentService.rows(java.util.List.of(a)).get(0).get("paid")).intValue();
        if (discount > a.getTotal() || a.getTotal() - discount < paid) {
            throw new DomainException("O desconto excede o saldo disponível. Estorne o excedente antes de alterar.");
        }
        int before = a.getDiscount();
        a.setDiscount(discount);
        appointments.save(a);
        audit.record("booking.discounted", id, actor, Map.of("before", before, "discount", discount, "reason", reason));
        return Rows.ok();
    }

    private Map<String, Object> resolve(Payload p, String actor) {
        String id = p.str("id");
        WaitlistEntry w = waitlist.findById(id).orElseThrow(() -> DomainException.notFound("Registro não encontrado."));
        w.setStatus(WaitlistStatus.CONTACTED);
        waitlist.save(w);
        audit.record("waitlist.contacted", id, actor);
        return Rows.ok();
    }
}
