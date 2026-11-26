package br.com.fade.barbearia.web;

import br.com.fade.barbearia.security.Auth;
import br.com.fade.barbearia.service.SnapshotService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Retrato do painel e revisão leve (somente administrador). */
@RestController
@RequestMapping("/api")
public class SnapshotController {
    private final SnapshotService snapshot;

    public SnapshotController(SnapshotService snapshot) {
        this.snapshot = snapshot;
    }

    @GetMapping("/snapshot")
    public Map<String, Object> snapshot(HttpServletRequest request) {
        Auth.requireAdmin(request);
        return snapshot.snapshot();
    }

    @GetMapping("/snapshot/revision")
    public Map<String, Object> revision(HttpServletRequest request) {
        Auth.requireAdmin(request);
        return Rows.of("revision", snapshot.revision());
    }
}
