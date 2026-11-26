package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.NotificationText;
import br.com.fade.barbearia.entity.Notification;
import br.com.fade.barbearia.repository.NotificationRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Central de notificações internas: reservas novas ou pendentes, cancelamentos, remarcações e horários liberados.
 * Os eventos são gravados na mesma transação da operação que os causou.
 */
@Service
public class NotificationService {
    private final NotificationRepository notifications;
    private final SettingsService settings;
    private final Clock clock;

    public NotificationService(NotificationRepository notifications, SettingsService settings, Clock clock) {
        this.notifications = notifications;
        this.settings = settings;
        this.clock = clock;
    }

    /**
     * Cria o evento. Com {@code dedupeKey}, repetir a mesma chave não duplica a notificação.
     * Deve rodar dentro da transação do chamador.
     */
    public void emit(
            String kind,
            String appointmentId,
            String customer,
            List<String> services,
            Instant start,
            Instant previousStart,
            boolean slotFreed,
            String dedupeKey) {
        if (dedupeKey != null && notifications.existsByDedupeKey(dedupeKey)) {
            return;
        }
        Instant now = clock.instant();
        Notification n = new Notification();
        n.setId(Hashing.newId());
        n.setKind(kind);
        n.setTitle(NotificationText.title(kind));
        n.setDetail(NotificationText.describe(
                kind, customer, services, start, previousStart, slotFreed, settings.zone(), now));
        n.setAppointmentId(appointmentId);
        n.setDedupeKey(dedupeKey);
        n.setCreatedAt(now);
        notifications.save(n);
    }

    @Transactional
    public Map<String, Object> list(boolean unreadOnly) {
        List<Notification> rows = unreadOnly
                ? notifications.findTop50ByReadAtIsNullOrderByCreatedAtDesc()
                : notifications.findTop50ByOrderByCreatedAtDesc();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Notification n : rows) {
            out.add(RowMapper.notification(n));
        }
        return Rows.of("notifications", out, "unread", notifications.countByReadAtIsNull());
    }

    /** {@code {operation: "read" | "unread" | "read_all", id?}} (a marcação é compartilhada entre administradores). */
    @Transactional
    public Map<String, Object> act(Payload p) {
        String operation = p.str("operation");
        Instant now = clock.instant();
        switch (operation) {
            case "read_all" -> {
                List<Notification> unread = notifications.findByReadAtIsNull();
                unread.forEach(n -> n.setReadAt(now));
                notifications.saveAll(unread);
            }
            case "read", "unread" -> {
                Notification n = notifications
                        .findById(p.str("id"))
                        .orElseThrow(() -> DomainException.notFound("Notificação não encontrada."));
                n.setReadAt("read".equals(operation) ? now : null);
                notifications.save(n);
            }
            default -> throw new DomainException("Operação inválida.");
        }
        return Rows.ok();
    }

    /** Marca como lida a notificação enviada pela ação {@code notification} do painel. */
    @Transactional
    public void markRead(String id) {
        notifications.findById(id).ifPresent(n -> {
            if (n.getReadAt() == null) {
                n.setReadAt(clock.instant());
                notifications.save(n);
            }
        });
    }
}
