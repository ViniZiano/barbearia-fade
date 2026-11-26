package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.LoyaltyKind;
import br.com.fade.barbearia.domain.LoyaltyMath;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.BarbershopSettings;
import br.com.fade.barbearia.entity.LoyaltyTransaction;
import br.com.fade.barbearia.repository.AppointmentItemRepository;
import br.com.fade.barbearia.repository.CustomerRepository;
import br.com.fade.barbearia.repository.LoyaltyRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;

/**
 * Programa de fidelidade por visitas: cada atendimento concluído que inclua um corte vale uma visita
 * (pontuação única por atendimento, sem retroativo); ao atingir a meta o cliente resgata o benefício.
 */
@Service
public class LoyaltyService implements ActionHandler {
    private final LoyaltyRepository loyalty;
    private final AppointmentItemRepository items;
    private final CustomerRepository customers;
    private final SettingsService settings;
    private final Audit audit;
    private final Clock clock;

    public LoyaltyService(
            LoyaltyRepository loyalty,
            AppointmentItemRepository items,
            CustomerRepository customers,
            SettingsService settings,
            Audit audit,
            Clock clock) {
        this.loyalty = loyalty;
        this.items = items;
        this.customers = customers;
        this.settings = settings;
        this.audit = audit;
        this.clock = clock;
    }

    @Override
    public Set<String> actions() {
        return Set.of("loyalty.redeem");
    }

    @Override
    public Map<String, Object> handle(String action, Payload p, String actor) {
        String customerId = p.str("id");
        BarbershopSettings s = settings.current();
        if (s.getLoyaltyVisits() <= 0) {
            throw new DomainException("Fidelidade desativada.");
        }
        customers.findById(customerId).orElseThrow(() -> DomainException.notFound("Cliente não encontrado."));
        LoyaltyMath.Balance balance = balance(customerId);
        if (!balance.redeemable()) {
            throw new DomainException("O cliente ainda não tem visitas suficientes.");
        }
        save(customerId, null, LoyaltyKind.REDEMPTION, s.getLoyaltyBenefit());
        audit.record("loyalty.redeemed", customerId, actor);
        return Rows.ok();
    }

    /** Registra a visita de um atendimento concluído, no máximo uma vez por atendimento. */
    public void awardVisit(Appointment appointment) {
        BarbershopSettings s = settings.current();
        if (s.getLoyaltyVisits() <= 0 || loyalty.existsByAppointmentId(appointment.getId())) {
            return;
        }
        boolean hasHaircut = items.findByAppointmentId(appointment.getId()).stream()
                .anyMatch(i -> "Corte".equals(i.getCategory()));
        if (hasHaircut) {
            save(appointment.getCustomerId(), appointment.getId(), LoyaltyKind.VISIT, null);
        }
    }

    /** Visitas, resgates e saldo do cliente conforme a meta atual. */
    public LoyaltyMath.Balance balance(String customerId) {
        int visits = 0;
        int redemptions = 0;
        for (LoyaltyTransaction t : loyalty.findByCustomerId(customerId)) {
            if (t.getKind() == LoyaltyKind.REDEMPTION) {
                redemptions++;
            } else {
                visits++;
            }
        }
        return LoyaltyMath.balance(visits, redemptions, settings.current().getLoyaltyVisits());
    }

    public List<LoyaltyTransaction> all() {
        return loyalty.findAll();
    }

    private void save(String customerId, String appointmentId, LoyaltyKind kind, String benefit) {
        LoyaltyTransaction t = new LoyaltyTransaction();
        t.setId(Hashing.newId());
        t.setCustomerId(customerId);
        t.setAppointmentId(appointmentId);
        t.setKind(kind);
        t.setBenefit(benefit);
        t.setCreatedAt(clock.instant());
        loyalty.save(t);
    }
}
