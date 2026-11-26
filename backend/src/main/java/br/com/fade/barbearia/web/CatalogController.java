package br.com.fade.barbearia.web;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.security.Auth;
import br.com.fade.barbearia.service.CatalogService;
import br.com.fade.barbearia.service.ProfessionalService;
import br.com.fade.barbearia.service.SettingsService;
import jakarta.servlet.http.HttpServletRequest;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Consultas administrativas de serviços, barbeiros, comissões e configurações da barbearia. */
@RestController
@RequestMapping("/api")
public class CatalogController {
    private final CatalogService catalog;
    private final ProfessionalService professionals;
    private final SettingsService settings;

    public CatalogController(CatalogService catalog, ProfessionalService professionals, SettingsService settings) {
        this.catalog = catalog;
        this.professionals = professionals;
        this.settings = settings;
    }

    @GetMapping("/catalog/services")
    public Map<String, Object> services(HttpServletRequest request) {
        Auth.requireAdmin(request);
        return Rows.of("services", catalog.all());
    }

    @GetMapping("/professionals")
    public Map<String, Object> professionals(HttpServletRequest request) {
        Auth.requireAdmin(request);
        return Rows.of("professionals", professionals.list(), "hours", professionals.hours());
    }

    /** Comissões do mês (AAAA-MM; padrão: mês atual) de um barbeiro. */
    @GetMapping("/professionals/{id}/commissions")
    public Map<String, Object> commissions(
            @PathVariable("id") String id,
            @RequestParam(value = "month", defaultValue = "") String month,
            HttpServletRequest request) {
        Auth.requireAdmin(request);
        YearMonth ym;
        try {
            ym = month.isBlank() ? YearMonth.from(settings.today()) : YearMonth.parse(month);
        } catch (DateTimeParseException e) {
            throw new DomainException("Informe o mês no formato AAAA-MM.");
        }
        return professionals.monthCommissions(id, ym);
    }

    @GetMapping("/settings")
    public Map<String, Object> settings(HttpServletRequest request) {
        Auth.requireAdmin(request);
        return Rows.of("settings", settings.view(settings.current()), "automations",
                br.com.fade.barbearia.service.RowMapper.automation(settings.automation()));
    }
}
