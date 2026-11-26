package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.entity.AutomationSettings;
import br.com.fade.barbearia.entity.BarbershopSettings;
import br.com.fade.barbearia.repository.AutomationSettingsRepository;
import br.com.fade.barbearia.repository.SettingsRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Personalização da barbearia: dados do estabelecimento, expediente padrão, intervalo, dias fechados,
 * passo da agenda, antecedência, horizonte, regras de cancelamento, meta mensal e fidelidade.
 * A linha de configurações é única e também serve de trava para serializar as operações da agenda.
 */
@Service
public class SettingsService {
    private final SettingsRepository settings;
    private final AutomationSettingsRepository automation;
    private final Audit audit;
    private final Clock clock;

    public SettingsService(
            SettingsRepository settings, AutomationSettingsRepository automation, Audit audit, Clock clock) {
        this.settings = settings;
        this.automation = automation;
        this.audit = audit;
        this.clock = clock;
    }

    public BarbershopSettings current() {
        return settings.findById(1).orElseThrow(() -> new IllegalStateException("Configurações não inicializadas."));
    }

    /** Trava pessimista: deve ser chamada no início de toda operação que altera a agenda ou o financeiro. */
    public BarbershopSettings lock() {
        return settings.lockSingleton().orElseThrow(() -> new IllegalStateException("Configurações não inicializadas."));
    }

    public AutomationSettings automation() {
        return automation.findById(1).orElseThrow(() -> new IllegalStateException("Automações não inicializadas."));
    }

    public ZoneId zone() {
        return TimeUtil.zone(current().getTimezone());
    }

    /** Hoje no fuso da barbearia. */
    public LocalDate today() {
        return TimeUtil.dayKey(clock.instant(), zone());
    }

    public List<Integer> closedDays(BarbershopSettings s) {
        List<Integer> out = new ArrayList<>();
        String raw = s.getClosedDays();
        if (raw == null || raw.isBlank()) {
            return out;
        }
        for (String part : raw.split(",")) {
            if (!part.isBlank()) {
                out.add(Integer.parseInt(part.trim()));
            }
        }
        return out;
    }

    /** Formato de {@code settings} no site (camelCase). */
    public Map<String, Object> view(BarbershopSettings s) {
        return Rows.of(
                "name", s.getName(),
                "professional", s.getProfessional(),
                "phone", s.getPhone(),
                "address", s.getAddress(),
                "timezone", s.getTimezone(),
                "opening", s.getOpening(),
                "closing", s.getClosing(),
                "breakStart", s.getBreakStart(),
                "breakEnd", s.getBreakEnd(),
                "closedDays", closedDays(s),
                "slotStep", s.getSlotStep(),
                "minNotice", s.getMinNotice(),
                "horizon", s.getHorizon(),
                "cancellationHours", s.getCancellationHours(),
                "requireConfirmation", s.isRequireConfirmation(),
                "monthlyGoal", s.getMonthlyGoal(),
                "loyaltyVisits", s.getLoyaltyVisits(),
                "loyaltyBenefit", s.getLoyaltyBenefit());
    }

    /** Mantém o nome exibido do profissional principal igual ao cadastro da equipe. */
    public void setProfessionalName(String name) {
        BarbershopSettings s = lock();
        s.setProfessional(name);
        settings.save(s);
    }

    /** Subconjunto público (página de agendamento): nada de metas nem regras internas. */
    public Map<String, Object> publicView(BarbershopSettings s) {
        return Rows.of(
                "name", s.getName(),
                "professional", s.getProfessional(),
                "address", s.getAddress(),
                "phone", s.getPhone(),
                "timezone", s.getTimezone(),
                "cancellationHours", s.getCancellationHours(),
                "horizon", s.getHorizon(),
                "requireConfirmation", s.isRequireConfirmation());
    }

    /**
     * Atualiza as configurações. Campos ausentes mantêm o valor atual (o site envia o objeto completo;
     * aceitar parcial é compatível com isso). Aplica as mesmas regras do schema do site.
     */
    @Transactional
    public Map<String, Object> update(Payload p, String actor) {
        BarbershopSettings s = lock();
        s.setName(p.has("name") ? p.str("name", 2, 100) : s.getName());
        s.setProfessional(p.has("professional") ? p.str("professional", 1, 100) : s.getProfessional());
        s.setPhone(p.text("phone", 30, s.getPhone()));
        s.setAddress(p.text("address", 300, s.getAddress()));
        if (p.has("timezone")) {
            s.setTimezone(TimeUtil.zone(p.str("timezone")).getId());
        }
        s.setOpening(p.integer("opening", 0, 1439, s.getOpening()));
        s.setClosing(p.integer("closing", 1, 1440, s.getClosing()));
        s.setBreakStart(p.integer("breakStart", 0, 1440, s.getBreakStart()));
        s.setBreakEnd(p.integer("breakEnd", 0, 1440, s.getBreakEnd()));
        if (p.has("closedDays")) {
            s.setClosedDays(p.integers("closedDays", 0, 6, 7).stream()
                    .sorted()
                    .map(String::valueOf)
                    .reduce((a, b) -> a + "," + b)
                    .orElse(""));
        }
        s.setSlotStep(p.integer("slotStep", 5, 120, s.getSlotStep()));
        s.setMinNotice(p.integer("minNotice", 0, 10080, s.getMinNotice()));
        s.setHorizon(p.integer("horizon", 1, 365, s.getHorizon()));
        s.setCancellationHours(p.integer("cancellationHours", 0, 168, s.getCancellationHours()));
        s.setRequireConfirmation(p.bool("requireConfirmation", s.isRequireConfirmation()));
        s.setMonthlyGoal(p.integer("monthlyGoal", 0, 100_000_000, s.getMonthlyGoal()));
        s.setLoyaltyVisits(p.integer("loyaltyVisits", 0, 100, s.getLoyaltyVisits()));
        s.setLoyaltyBenefit(p.text("loyaltyBenefit", 200, s.getLoyaltyBenefit()));
        if (s.getClosing() <= s.getOpening() || s.getBreakEnd() < s.getBreakStart()) {
            throw new DomainException("Revise o expediente e o intervalo.");
        }
        settings.save(s);
        audit.record("settings.saved", "1", actor);
        return view(s);
    }
}
