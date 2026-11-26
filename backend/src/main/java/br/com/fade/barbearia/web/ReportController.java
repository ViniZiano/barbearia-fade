package br.com.fade.barbearia.web;

import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.security.Auth;
import br.com.fade.barbearia.service.ReportService;
import br.com.fade.barbearia.service.SettingsService;
import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Relatórios (somente administrador): faturamento, serviços mais feitos, ticket médio e desempenho. */
@RestController
@RequestMapping("/api")
public class ReportController {
    private final ReportService reports;
    private final SettingsService settings;

    public ReportController(ReportService reports, SettingsService settings) {
        this.reports = reports;
        this.settings = settings;
    }

    /** Período padrão: do dia 1 do mês atual até hoje. */
    @GetMapping("/reports/summary")
    public Map<String, Object> summary(
            @RequestParam(value = "from", defaultValue = "") String from,
            @RequestParam(value = "to", defaultValue = "") String to,
            HttpServletRequest request) {
        Auth.requireAdmin(request);
        return reports.summary(start(from), end(to));
    }

    @GetMapping("/reports/export.csv")
    public ResponseEntity<String> export(
            @RequestParam(value = "from", defaultValue = "") String from,
            @RequestParam(value = "to", defaultValue = "") String to,
            HttpServletRequest request) {
        Auth.requireAdmin(request);
        LocalDate f = start(from);
        LocalDate t = end(to);
        return ResponseEntity.ok()
                .header("Content-Type", "text/csv; charset=utf-8")
                .header("Content-Disposition", "attachment; filename=\"relatorio-" + f + "-a-" + t + ".csv\"")
                .body(reports.csv(f, t));
    }

    private LocalDate start(String from) {
        return from.isBlank() ? settings.today().withDayOfMonth(1) : TimeUtil.parseDate(from);
    }

    private LocalDate end(String to) {
        return to.isBlank() ? settings.today() : TimeUtil.parseDate(to);
    }
}
