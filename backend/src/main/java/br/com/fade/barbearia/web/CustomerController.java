package br.com.fade.barbearia.web;

import br.com.fade.barbearia.security.Auth;
import br.com.fade.barbearia.service.CustomerService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Clientes (somente administrador): busca, ficha com histórico/preferências/frequência e exportação CSV. */
@RestController
@RequestMapping("/api")
public class CustomerController {
    private final CustomerService customers;

    public CustomerController(CustomerService customers) {
        this.customers = customers;
    }

    @GetMapping("/customers")
    public Map<String, Object> list(
            @RequestParam(value = "q", defaultValue = "") String q, HttpServletRequest request) {
        Auth.requireAdmin(request);
        List<Map<String, Object>> rows = customers.list(q);
        return Rows.of("customers", rows);
    }

    @GetMapping("/customers/{id}")
    public Map<String, Object> record(@PathVariable("id") String id, HttpServletRequest request) {
        Auth.requireAdmin(request);
        return customers.record(id);
    }

    @GetMapping("/customers/{id}/export.csv")
    public ResponseEntity<String> export(@PathVariable("id") String id, HttpServletRequest request) {
        Auth.requireAdmin(request);
        return ResponseEntity.ok()
                .header("Content-Type", "text/csv; charset=utf-8")
                .header("Content-Disposition", "attachment; filename=\"cliente-" + id + ".csv\"")
                .body(customers.exportCsv(id));
    }
}
