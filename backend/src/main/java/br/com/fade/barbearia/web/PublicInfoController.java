package br.com.fade.barbearia.web;

import br.com.fade.barbearia.entity.BarberService;
import br.com.fade.barbearia.entity.Professional;
import br.com.fade.barbearia.repository.BarberServiceRepository;
import br.com.fade.barbearia.repository.ProfessionalRepository;
import br.com.fade.barbearia.service.DepositService;
import br.com.fade.barbearia.service.RowMapper;
import br.com.fade.barbearia.service.SettingsService;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Dados públicos da página de agendamento: barbearia, serviços ativos, equipe e sinal online. */
@RestController
@RequestMapping("/api")
public class PublicInfoController {
    private final SettingsService settings;
    private final BarberServiceRepository services;
    private final ProfessionalRepository professionals;
    private final DepositService deposits;

    public PublicInfoController(
            SettingsService settings, BarberServiceRepository services, ProfessionalRepository professionals, DepositService deposits) {
        this.settings = settings;
        this.services = services;
        this.professionals = professionals;
        this.deposits = deposits;
    }

    @Transactional
    @GetMapping("/public")
    public Map<String, Object> info() {
        List<Map<String, Object>> serviceRows = new ArrayList<>();
        for (BarberService s : services.findByActiveTrueOrderByPriceAsc()) {
            serviceRows.add(RowMapper.service(s));
        }
        List<Professional> team = new ArrayList<>(professionals.findByActiveTrueOrderByNameAsc());
        team.sort(Comparator.comparing((Professional p) -> !"ph".equals(p.getId())).thenComparing(Professional::getName));
        List<Map<String, Object>> teamRows = new ArrayList<>();
        for (Professional p : team) {
            teamRows.add(Rows.of("id", p.getId(), "name", p.getName(), "specialty", p.getSpecialty()));
        }
        return Rows.of(
                "demo", false,
                "settings", settings.publicView(settings.current()),
                "services", serviceRows,
                "professionals", teamRows,
                "deposit", Rows.of("enabled", deposits.enabled(), "percent", settings.automation().getDepositPercent()));
    }
}
