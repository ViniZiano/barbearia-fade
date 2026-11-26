package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.entity.BarberService;
import br.com.fade.barbearia.repository.BarberServiceRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Catálogo de serviços (cortes, barba, combos): nome, preço em centavos, duração, tempo de preparo,
 * categoria e disponibilidade. Reservas já feitas guardam uma cópia do serviço, então mudar preço ou duração
 * nunca altera o histórico. Também expõe a ação {@code settings} (personalizar a barbearia).
 */
@Service
public class CatalogService implements ActionHandler {
    private final BarberServiceRepository services;
    private final SettingsService settings;
    private final Audit audit;

    public CatalogService(BarberServiceRepository services, SettingsService settings, Audit audit) {
        this.services = services;
        this.settings = settings;
        this.audit = audit;
    }

    @Override
    public Set<String> actions() {
        return Set.of("service", "settings");
    }

    @Override
    public Map<String, Object> handle(String action, Payload p, String actor) {
        if ("settings".equals(action)) {
            settings.update(p, actor);
            return Rows.ok();
        }
        String id = p.has("id") ? p.str("id", 1, 100) : Hashing.newId();
        BarberService s = services.findById(id).orElseGet(() -> {
            BarberService n = new BarberService();
            n.setId(id);
            return n;
        });
        s.setName(p.str("name", 2, 100));
        s.setDescription(p.text("description", 500, ""));
        s.setPrice(p.integer("price", 0, 10_000_000));
        s.setDuration(p.integer("duration", 5, 480));
        s.setPreparation(p.integer("preparation", 0, 120));
        s.setCategory(p.str("category", 1, 60));
        s.setActive(p.bool("active"));
        services.save(s);
        audit.record("service.saved", id, actor, Map.of("price", s.getPrice(), "duration", s.getDuration()));
        return Rows.ok();
    }

    /** Todos os serviços (inclusive inativos), ordenados por nome. */
    @Transactional
    public List<Map<String, Object>> all() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (BarberService s : services.findAllByOrderByNameAsc()) {
            out.add(RowMapper.service(s));
        }
        return out;
    }

    /** Serviço por id (404 se não existir). */
    public BarberService get(String id) {
        return services.findById(id).orElseThrow(() -> DomainException.notFound("Serviço não encontrado."));
    }
}
