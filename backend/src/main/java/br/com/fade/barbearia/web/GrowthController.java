package br.com.fade.barbearia.web;

import br.com.fade.barbearia.security.Auth;
import br.com.fade.barbearia.service.CustomerService;
import br.com.fade.barbearia.service.GrowthService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Crescimento e relacionamento (somente administrador): retorno de clientes, pacotes, equipe e lembretes. */
@RestController
@RequestMapping("/api")
public class GrowthController {
    private final GrowthService growth;
    private final CustomerService customers;

    public GrowthController(GrowthService growth, CustomerService customers) {
        this.growth = growth;
        this.customers = customers;
    }

    @GetMapping("/growth")
    public Map<String, Object> growth(@RequestParam(value = "days", defaultValue = "30") String days, HttpServletRequest request) {
        Auth.requireAdmin(request);
        int parsed;
        try {
            parsed = Integer.parseInt(days.trim());
        } catch (NumberFormatException e) {
            parsed = 30;
        }
        return growth.growthData(Math.min(365, Math.max(1, parsed)));
    }

    @GetMapping("/growth/preferences")
    public Map<String, Object> preferences(
            @RequestParam(value = "customer", defaultValue = "") String customer, HttpServletRequest request) {
        Auth.requireAdmin(request);
        return customers.preferenceData(customer);
    }

    /** Recuperar clientes: quem não voltou há {@code days} dias (padrão 45), com link de WhatsApp quando autorizado. */
    @GetMapping("/retention")
    public Map<String, Object> retention(@RequestParam(value = "days", defaultValue = "45") String days, HttpServletRequest request) {
        Auth.requireAdmin(request);
        int parsed;
        try {
            parsed = Integer.parseInt(days.trim());
        } catch (NumberFormatException e) {
            parsed = 45;
        }
        int d = Math.min(365, Math.max(1, parsed));
        return Rows.of("days", d, "customers", growth.returningCustomers(d));
    }
}
