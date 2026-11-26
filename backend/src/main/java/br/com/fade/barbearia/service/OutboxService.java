package br.com.fade.barbearia.service;

import br.com.fade.barbearia.config.AppProperties;
import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.MessageChannel;
import br.com.fade.barbearia.domain.MessageStatus;
import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.domain.WaitlistStatus;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.AutomationSettings;
import br.com.fade.barbearia.entity.BarbershopSettings;
import br.com.fade.barbearia.entity.OutboundMessage;
import br.com.fade.barbearia.entity.Professional;
import br.com.fade.barbearia.entity.ReminderLink;
import br.com.fade.barbearia.entity.WaitlistEntry;
import br.com.fade.barbearia.entity.WaitlistOffer;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.AutomationSettingsRepository;
import br.com.fade.barbearia.repository.OutboundMessageRepository;
import br.com.fade.barbearia.repository.ProfessionalRepository;
import br.com.fade.barbearia.repository.ReminderLinkRepository;
import br.com.fade.barbearia.repository.WaitlistOfferRepository;
import br.com.fade.barbearia.repository.WaitlistRepository;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Fila de envios (outbox): monta lembretes de atendimento e avisos de vaga da lista de espera e entrega cada
 * mensagem em uma transação curta. Cada mensagem tem chave de deduplicação, então rodar a rotina várias vezes
 * nunca duplica envios; um envio interrompido fica retido para conferência em vez de ser reenviado sozinho.
 */
@Service
public class OutboxService {
    private static final EnumSet<AppointmentStatus> OPEN = EnumSet.of(AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");

    /** Mensagem reservada para envio, ou {@code skip} quando foi cancelada por perder o sentido. */
    public record Claim(OutboundMessage message, boolean skip) {
    }

    private final OutboundMessageRepository messages;
    private final AppointmentRepository appointments;
    private final ReminderLinkRepository reminderLinks;
    private final WaitlistRepository waitlist;
    private final WaitlistOfferRepository offers;
    private final ProfessionalRepository professionals;
    private final AutomationSettingsRepository automation;
    private final AvailabilityService availability;
    private final SettingsService settings;
    private final AppProperties props;
    private final Json json;
    private final Clock clock;

    public OutboxService(
            OutboundMessageRepository messages,
            AppointmentRepository appointments,
            ReminderLinkRepository reminderLinks,
            WaitlistRepository waitlist,
            WaitlistOfferRepository offers,
            ProfessionalRepository professionals,
            AutomationSettingsRepository automation,
            AvailabilityService availability,
            SettingsService settings,
            AppProperties props,
            Json json,
            Clock clock) {
        this.messages = messages;
        this.appointments = appointments;
        this.reminderLinks = reminderLinks;
        this.waitlist = waitlist;
        this.offers = offers;
        this.professionals = professionals;
        this.automation = automation;
        this.availability = availability;
        this.settings = settings;
        this.props = props;
        this.json = json;
        this.clock = clock;
    }

    /** Origem pública para links nas mensagens; exige HTTPS fora da demonstração. */
    String origin() {
        String origin = AppProperties.originOf(props.url());
        if (!props.seedDemo() && !origin.startsWith("https://")) {
            throw new DomainException("Configure APP_URL com HTTPS.");
        }
        return origin;
    }

    /** Cancela envios obsoletos, retém os interrompidos e enfileira lembretes e avisos de vaga. Retorna a fila. */
    @Transactional
    public Map<String, Object> queue() {
        settings.lock();
        AutomationSettings config = settings.automation();
        BarbershopSettings s = settings.current();
        ZoneId zone = settings.zone();
        Instant now = clock.instant();

        List<OutboundMessage> pending = messages.findByStatusIn(EnumSet.of(MessageStatus.QUEUED, MessageStatus.FAILED));
        Map<String, Appointment> byId = new HashMap<>();
        for (OutboundMessage m : pending) {
            if (m.getAppointmentId() == null) {
                continue;
            }
            Appointment a = byId.computeIfAbsent(m.getAppointmentId(), id -> appointments.findById(id).orElse(null));
            if (a == null || !OPEN.contains(a.getStatus()) || !a.getStartAt().isAfter(now)) {
                m.setStatus(MessageStatus.CANCELLED);
                messages.save(m);
            }
        }
        for (OutboundMessage m : messages.findByStatusAndDueAtBefore(MessageStatus.SENDING, now.minus(Duration.ofMinutes(15)))) {
            m.setStatus(MessageStatus.FAILED);
            m.setLastError("Envio interrompido. Confira a entrega no provedor antes de tentar novamente.");
            messages.save(m);
        }

        if (config.isReminders()) {
            Instant until = now.plus(Duration.ofHours(config.getReminderHours()));
            for (Appointment a : appointments.findByStatusInAndStartAtAfterAndStartAtLessThanEqual(OPEN, now, until)) {
                String dedupe = "reminder:" + a.getId() + ":" + Rows.iso(a.getStartAt());
                if (messages.existsByDedupeKey(dedupe)) {
                    continue;
                }
                String destination = config.getChannel() == MessageChannel.EMAIL ? a.getContactEmail() : a.getContactPhone();
                if (destination == null || destination.isBlank()) {
                    continue;
                }
                String name = a.getContactName() == null || a.getContactName().isBlank() ? "cliente" : a.getContactName();
                String token = Hashing.newToken();
                ReminderLink link = new ReminderLink();
                link.setTokenHash(Hashing.sha256(token));
                link.setAppointmentId(a.getId());
                link.setExpiresAt(a.getStartAt());
                reminderLinks.save(link);
                String date = DATE.withZone(zone).format(a.getStartAt());
                String time = TIME.withZone(zone).format(a.getStartAt());
                String url = origin() + "/reserva/" + token;
                OutboundMessage m = newMessage(dedupe, config.getChannel(), destination, now);
                m.setAppointmentId(a.getId());
                m.setBody("Olá, " + name + "! Seu atendimento na " + s.getName() + " está marcado para " + date + ", às " + time
                        + ". Confirme ou gerencie sua reserva: " + url);
                m.setPayload(templateVariables(name.split("\\s+")[0], date, time, url));
                messages.save(m);
            }
        }

        if (config.isWaitlist() && config.getChannel() == MessageChannel.WHATSAPP) {
            List<Professional> team = new ArrayList<>(professionals.findByActiveTrueOrderByNameAsc());
            team.sort(Comparator.comparing(Professional::getId));
            for (WaitlistEntry w : waitlist.findTop50ByStatusAndConsentTrueAndDesiredDateGreaterThanEqualOrderByCreatedAtAsc(
                    WaitlistStatus.WAITING, settings.today())) {
                if (offers.existsByWaitlistIdAndExpiresAtAfter(w.getId(), now)) {
                    continue;
                }
                for (Professional p : team) {
                    Optional<Instant> start = availability.slots(w.getDesiredDate(), List.of(w.getServiceId()), null, p.getId()).stream()
                            .filter(at -> {
                                int minute = TimeUtil.minuteOfDay(at, zone);
                                return minute >= w.getStartMinute() && minute <= w.getEndMinute();
                            })
                            .findFirst();
                    if (start.isEmpty()) {
                        continue;
                    }
                    Instant at = start.get();
                    if (!offers.existsByWaitlistIdAndStartAt(w.getId(), at)) {
                        String token = Hashing.newToken();
                        WaitlistOffer offer = new WaitlistOffer();
                        offer.setId(Hashing.newId());
                        offer.setWaitlistId(w.getId());
                        offer.setProfessionalId(p.getId());
                        offer.setStartAt(at);
                        offer.setTokenHash(Hashing.sha256(token));
                        Instant limit = now.plus(Duration.ofMinutes(30));
                        offer.setExpiresAt(limit.isBefore(at) ? limit : at);
                        offers.save(offer);
                        String time = TIME.withZone(zone).format(at);
                        String url = origin() + "/vaga/" + token;
                        OutboundMessage m = newMessage("offer:" + offer.getId(), MessageChannel.WHATSAPP, w.getPhone(), now);
                        m.setWaitlistId(w.getId());
                        m.setBody("Olá, " + w.getName() + "! Surgiu uma vaga na " + s.getName() + " às " + time + ", dia "
                                + TimeUtil.dayKey(at, zone) + ". Consulte e aceite em até 30 minutos: " + url
                                + ". A disponibilidade será conferida ao aceitar.");
                        m.setPayload(templateVariables(w.getName().split("\\s+")[0], DATE.withZone(zone).format(at), time, url));
                        messages.save(m);
                    }
                    break;
                }
            }
        }
        return Rows.of("queued", messages.countByStatus(MessageStatus.QUEUED));
    }

    private OutboundMessage newMessage(String dedupe, MessageChannel channel, String destination, Instant now) {
        OutboundMessage m = new OutboundMessage();
        m.setId(Hashing.newId());
        m.setDedupeKey(dedupe);
        m.setChannel(channel);
        m.setDestination(destination);
        m.setStatus(MessageStatus.QUEUED);
        m.setAttempts(0);
        m.setDueAt(now);
        m.setCreatedAt(now);
        return m;
    }

    private String templateVariables(String name, String date, String time, String url) {
        Map<String, String> vars = new LinkedHashMap<>();
        vars.put("1", name);
        vars.put("2", date);
        vars.put("3", time);
        vars.put("4", url);
        return json.write(vars);
    }

    /** Marca a próxima mensagem vencida como "enviando" (ou a cancela se perdeu o sentido). {@code null} = fila vazia. */
    @Transactional
    public Claim claimNext() {
        settings.lock();
        Instant now = clock.instant();
        Optional<OutboundMessage> next = messages.findFirstByStatusAndDueAtLessThanEqualOrderByDueAtAsc(MessageStatus.QUEUED, now);
        if (next.isEmpty()) {
            return null;
        }
        OutboundMessage m = next.get();
        AutomationSettings config = settings.automation();
        boolean valid = true;
        if (m.getAppointmentId() != null) {
            Appointment a = appointments.findById(m.getAppointmentId()).orElse(null);
            valid = a != null && OPEN.contains(a.getStatus()) && a.getStartAt().isAfter(now)
                    && m.getDedupeKey().endsWith(Rows.iso(a.getStartAt())) && config.isReminders();
        }
        if (valid && m.getWaitlistId() != null) {
            String offerId = m.getDedupeKey().replaceFirst("^offer:", "");
            Optional<WaitlistOffer> offer = offers.findById(offerId);
            Optional<WaitlistEntry> entry = offer.flatMap(o -> waitlist.findById(o.getWaitlistId()));
            valid = offer.isPresent() && offer.get().getExpiresAt().isAfter(now) && offer.get().getAcceptedAt() == null
                    && entry.isPresent() && entry.get().getStatus() == WaitlistStatus.WAITING && config.isWaitlist();
        }
        if (!valid) {
            m.setStatus(MessageStatus.CANCELLED);
            messages.save(m);
            return new Claim(m, true);
        }
        m.setStatus(MessageStatus.SENDING);
        m.setAttempts(m.getAttempts() + 1);
        m.setDueAt(now);
        messages.save(m);
        return new Claim(m, false);
    }

    @Transactional
    public void markSent(String id) {
        messages.findById(id).ifPresent(m -> {
            m.setStatus(MessageStatus.SENT);
            m.setSentAt(clock.instant());
            m.setLastError(null);
            messages.save(m);
        });
    }

    @Transactional
    public void markFailed(String id) {
        messages.findById(id).ifPresent(m -> {
            m.setStatus(MessageStatus.FAILED);
            m.setLastError("Entrega não confirmada. Confira o provedor antes de tentar novamente.");
            messages.save(m);
        });
    }

    @Transactional
    public void touchRun() {
        AutomationSettings a = settings.automation();
        a.setLastRunAt(clock.instant());
        automation.save(a);
    }
}
