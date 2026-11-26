package br.com.fade.barbearia.web;

import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.security.Auth;
import br.com.fade.barbearia.service.FinanceService;
import br.com.fade.barbearia.service.SettingsService;
import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Financeiro do dia (somente administrador): resumo do caixa por data. */
@RestController
@RequestMapping("/api")
public class FinanceController {
    private final FinanceService finance;
    private final SettingsService settings;

    public FinanceController(FinanceService finance, SettingsService settings) {
        this.finance = finance;
        this.settings = settings;
    }

    /** Resumo do dia (padrão: hoje): recebido, estornos, despesas, dinheiro e formas de pagamento. */
    @GetMapping("/finance/summary")
    public Map<String, Object> summary(@RequestParam(value = "date", defaultValue = "") String date, HttpServletRequest request) {
        Auth.requireAdmin(request);
        LocalDate day = date.isBlank() ? settings.today() : TimeUtil.parseDate(date);
        return finance.summaryView(day);
    }
}
