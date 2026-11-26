package br.com.fade.barbearia.service;

import br.com.fade.barbearia.config.AppProperties;
import br.com.fade.barbearia.domain.MessageChannel;
import br.com.fade.barbearia.domain.UserRole;
import br.com.fade.barbearia.entity.AppUser;
import br.com.fade.barbearia.entity.AutomationSettings;
import br.com.fade.barbearia.entity.BarberService;
import br.com.fade.barbearia.entity.BarbershopSettings;
import br.com.fade.barbearia.entity.Professional;
import br.com.fade.barbearia.repository.AutomationSettingsRepository;
import br.com.fade.barbearia.repository.BarberServiceRepository;
import br.com.fade.barbearia.repository.ProfessionalRepository;
import br.com.fade.barbearia.repository.SettingsRepository;
import br.com.fade.barbearia.repository.UserRepository;
import java.time.Clock;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Dados mínimos para a aplicação funcionar (mesmos padrões do site em {@code db.ts}): configurações da barbearia,
 * automações desligadas, profissional "ph" e o primeiro administrador. Tudo idempotente; nunca sobrescreve dados.
 */
@Service
public class BootstrapService {
    private final SettingsRepository settings;
    private final AutomationSettingsRepository automation;
    private final ProfessionalRepository professionals;
    private final BarberServiceRepository services;
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final AppProperties props;
    private final Clock clock;

    public BootstrapService(
            SettingsRepository settings,
            AutomationSettingsRepository automation,
            ProfessionalRepository professionals,
            BarberServiceRepository services,
            UserRepository users,
            PasswordEncoder encoder,
            AppProperties props,
            Clock clock) {
        this.settings = settings;
        this.automation = automation;
        this.professionals = professionals;
        this.services = services;
        this.users = users;
        this.encoder = encoder;
        this.props = props;
        this.clock = clock;
    }

    @Transactional
    public void ensureDefaults() {
        if (!settings.existsById(1)) {
            BarbershopSettings s = new BarbershopSettings();
            s.setId(1);
            s.setName("Fade");
            s.setProfessional("PH");
            s.setPhone("");
            s.setAddress("");
            s.setTimezone("America/Recife");
            s.setOpening(540);
            s.setClosing(1200);
            s.setBreakStart(720);
            s.setBreakEnd(780);
            s.setClosedDays("0");
            s.setSlotStep(15);
            s.setMinNotice(30);
            s.setHorizon(60);
            s.setCancellationHours(2);
            s.setRequireConfirmation(true);
            s.setMonthlyGoal(0);
            s.setLoyaltyVisits(0);
            s.setLoyaltyBenefit("");
            settings.save(s);
        }
        if (!automation.existsById(1)) {
            AutomationSettings a = new AutomationSettings();
            a.setId(1);
            a.setReminders(false);
            a.setReminderHours(24);
            a.setChannel(MessageChannel.EMAIL);
            a.setWaitlist(false);
            a.setDepositPercent(0);
            automation.save(a);
        }
        if (!professionals.existsById("ph")) {
            Professional p = new Professional();
            p.setId("ph");
            p.setName("PH");
            p.setSpecialty("");
            p.setActive(true);
            p.setCommissionBasisPoints(0);
            professionals.save(p);
        }
        AppProperties.Admin admin = props.admin();
        if (users.count() == 0 && admin.configured()) {
            AppUser u = new AppUser();
            u.setId("admin");
            u.setName(admin.name() == null || admin.name().isBlank() ? "PH" : admin.name());
            u.setEmail(admin.email().trim().toLowerCase());
            u.setPasswordHash(encoder.encode(admin.password()));
            u.setRole(UserRole.ADMIN);
            u.setCreatedAt(clock.instant());
            users.save(u);
        }
        if (props.seedDemo() && services.count() == 0) {
            service("corte", "Corte masculino", "Na tesoura ou na máquina, do seu jeito.", 4500, 35, 5, "Corte");
            service("degrade", "Degradê", "Transição precisa e acabamento impecável.", 5000, 45, 5, "Corte");
            service("barba", "Barba completa", "Desenho, toalha quente e finalização.", 3500, 25, 5, "Barba");
            service("combo", "Corte + barba", "Seu visual completo, em um só atendimento.", 7500, 60, 5, "Corte");
            service("acabamento", "Acabamento", "Os detalhes que fazem a diferença.", 2000, 15, 0, "Acabamento");
            service("sobrancelha", "Sobrancelha", "Alinhamento natural e preciso.", 1500, 10, 0, "Adicional");
        }
    }

    private void service(String id, String name, String description, int price, int duration, int preparation, String category) {
        BarberService s = new BarberService();
        s.setId(id);
        s.setName(name);
        s.setDescription(description);
        s.setPrice(price);
        s.setDuration(duration);
        s.setPreparation(preparation);
        s.setActive(true);
        s.setCategory(category);
        services.save(s);
    }
}
