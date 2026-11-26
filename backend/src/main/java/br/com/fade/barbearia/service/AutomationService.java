package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.WaitlistStatus;
import br.com.fade.barbearia.entity.Professional;
import br.com.fade.barbearia.entity.WaitlistEntry;
import br.com.fade.barbearia.entity.WaitlistOffer;
import br.com.fade.barbearia.repository.BarberServiceRepository;
import br.com.fade.barbearia.repository.ProfessionalRepository;
import br.com.fade.barbearia.repository.WaitlistOfferRepository;
import br.com.fade.barbearia.repository.WaitlistRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Automações: processa a fila de lembretes/avisos e atende os convites de vaga da lista de espera.
 * O envio externo acontece fora de qualquer transação para nunca segurar a trava da agenda.
 */
@Service
public class AutomationService {
    private static final Logger LOG = LoggerFactory.getLogger(AutomationService.class);
    private static final int BATCH = 25;

    private final OutboxService outbox;
    private final MessageGateway gateway;
    private final BookingService booking;
    private final SettingsService settings;
    private final WaitlistRepository waitlist;
    private final WaitlistOfferRepository offers;
    private final BarberServiceRepository services;
    private final ProfessionalRepository professionals;
    private final Audit audit;
    private final Json json;
    private final Clock clock;

    public AutomationService(
            OutboxService outbox,
            MessageGateway gateway,
            BookingService booking,
            SettingsService settings,
            WaitlistRepository waitlist,
            WaitlistOfferRepository offers,
            BarberServiceRepository services,
            ProfessionalRepository professionals,
            Audit audit,
            Json json,
            Clock clock) {
        this.outbox = outbox;
        this.gateway = gateway;
        this.booking = booking;
        this.settings = settings;
        this.waitlist = waitlist;
        this.offers = offers;
        this.services = services;
        this.professionals = professionals;
        this.audit = audit;
        this.json = json;
        this.clock = clock;
    }

    /** Enfileira e envia até 25 mensagens vencidas. Falhas ficam registradas na fila para reenvio manual. */
    public Map<String, Object> run() {
        outbox.queue();
        outbox.touchRun();
        int sent = 0;
        for (int i = 0; i < BATCH; i++) {
            OutboxService.Claim claim = outbox.claimNext();
            if (claim == null) {
                break;
            }
            if (claim.skip()) {
                continue;
            }
            try {
                gateway.send(claim.message());
                outbox.markSent(claim.message().getId());
                sent++;
            } catch (Exception e) {
                if (e instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                LOG.warn("Falha ao enviar mensagem {}: {}", claim.message().getId(), e.getClass().getSimpleName());
                outbox.markFailed(claim.message().getId());
            }
        }
        return Rows.of("sent", sent);
    }

    /** {@code GET /api/offer?token=}: dados do convite de vaga (410 se expirou ou já foi usado). */
    @Transactional
    public Map<String, Object> offer(String token) {
        WaitlistOffer o = validOffer(token, false);
        WaitlistEntry w = waitlist.findById(o.getWaitlistId()).orElseThrow();
        Professional p = professionals.findById(o.getProfessionalId()).orElseThrow();
        String service = services.findById(w.getServiceId()).map(s -> s.getName()).orElse("");
        Map<String, Object> out = new HashMap<>();
        out.put("name", w.getName());
        out.put("service", service);
        out.put("start", Rows.iso(o.getStartAt()));
        out.put("professional", p.getName());
        out.put("expires", Rows.iso(o.getExpiresAt()));
        out.put("timezone", settings.current().getTimezone());
        return out;
    }

    /** {@code POST /api/offer}: aceita a vaga; a disponibilidade é conferida de novo ao agendar. */
    @Transactional
    public Map<String, Object> accept(String token) {
        settings.lock();
        WaitlistOffer o = validOffer(token, true);
        WaitlistEntry w = waitlist.findById(o.getWaitlistId()).orElseThrow();
        if (w.getStatus() != WaitlistStatus.WAITING) {
            throw new DomainException("Este convite expirou ou já foi utilizado.", 410);
        }
        Map<String, Object> body = new HashMap<>();
        body.put("name", w.getName());
        body.put("phone", w.getPhone());
        body.put("email", "");
        body.put("communication", true);
        body.put("serviceIds", java.util.List.of(w.getServiceId()));
        body.put("professionalId", o.getProfessionalId());
        body.put("start", Rows.iso(o.getStartAt()));
        body.put("key", "waitlist-offer:" + Hashing.sha256(o.getId()));
        body.put("source", "public");
        Map<String, Object> result = booking.bookInTransaction(Payload.of(json.mapper().valueToTree(body)), "visitor");
        o.setAcceptedAt(clock.instant());
        o.setAppointmentId((String) result.get("id"));
        offers.save(o);
        w.setStatus(WaitlistStatus.BOOKED);
        waitlist.save(w);
        audit.record("waitlist.accepted", w.getId(), "visitor");
        return result;
    }

    private WaitlistOffer validOffer(String token, boolean allowAccepted) {
        if (token == null || token.length() < 32 || token.length() > 100) {
            throw DomainException.notFound("Convite inválido.");
        }
        WaitlistOffer o = offers.findByTokenHash(Hashing.sha256(token)).orElse(null);
        boolean usable = o != null && o.getExpiresAt().isAfter(clock.instant()) && (o.getAcceptedAt() == null);
        if (!usable) {
            throw new DomainException("Este convite expirou ou já foi utilizado.", 410);
        }
        return o;
    }

    Instant now() {
        return clock.instant();
    }
}
