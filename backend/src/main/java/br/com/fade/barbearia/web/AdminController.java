package br.com.fade.barbearia.web;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.security.Auth;
import br.com.fade.barbearia.service.AdminActionService;
import br.com.fade.barbearia.service.Json;
import br.com.fade.barbearia.service.NotificationService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Painel: ação administrativa única ({@code POST /api/action}, como no site) e notificações. */
@RestController
@RequestMapping("/api")
public class AdminController {
    private final AdminActionService actions;
    private final NotificationService notifications;
    private final Json json;

    public AdminController(AdminActionService actions, NotificationService notifications, Json json) {
        this.actions = actions;
        this.notifications = notifications;
        this.json = json;
    }

    /** Corpo: {@code {"action": "appointment.confirm", "payload": {...}}}. */
    @PostMapping("/action")
    public Map<String, Object> action(@RequestBody String raw, HttpServletRequest request) {
        String actor = Auth.requireAdmin(request).id();
        Payload body = Payload.parse(json.mapper(), raw);
        String action = body.text("action", 80, "");
        if (action.isBlank()) {
            throw new DomainException("Ação inválida.");
        }
        Payload payload = body.has("payload") ? body.object("payload") : Payload.empty();
        return actions.dispatch(action, payload, actor);
    }

    @GetMapping("/notifications")
    public Map<String, Object> notifications(
            @RequestParam(value = "unread", defaultValue = "false") boolean unread, HttpServletRequest request) {
        Auth.requireAdmin(request);
        return notifications.list(unread);
    }

    @PostMapping("/notifications")
    public Map<String, Object> notificationAction(@RequestBody String raw, HttpServletRequest request) {
        Auth.requireAdmin(request);
        return notifications.act(Payload.parse(json.mapper(), raw));
    }
}
