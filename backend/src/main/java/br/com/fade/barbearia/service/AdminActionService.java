package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.web.Payload;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Despacha {@code POST /api/action} para o {@link ActionHandler} dono da ação. Toda ação roda em uma única
 * transação que começa travando a linha de configurações, o que serializa agenda e financeiro
 * (equivale ao {@code locked()} do site). A ação {@code notification} apenas marca a notificação como lida.
 */
@Service
public class AdminActionService {
    private final Map<String, ActionHandler> byAction = new HashMap<>();
    private final SettingsService settings;
    private final NotificationService notifications;

    public AdminActionService(List<ActionHandler> handlers, SettingsService settings, NotificationService notifications) {
        this.settings = settings;
        this.notifications = notifications;
        for (ActionHandler handler : handlers) {
            for (String action : handler.actions()) {
                ActionHandler previous = byAction.put(action, handler);
                if (previous != null) {
                    throw new IllegalStateException("Ação duplicada: " + action);
                }
            }
        }
    }

    @Transactional
    public Map<String, Object> dispatch(String action, Payload payload, String actor) {
        if ("notification".equals(action)) {
            notifications.markRead(payload.str("id"));
            return br.com.fade.barbearia.web.Rows.ok();
        }
        ActionHandler handler = byAction.get(action);
        if (handler == null) {
            throw DomainException.notFound("Ação desconhecida.");
        }
        settings.lock();
        return handler.handle(action, payload, actor);
    }
}
