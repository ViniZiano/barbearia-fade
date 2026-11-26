package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.entity.AuditLog;
import br.com.fade.barbearia.repository.AuditLogRepository;
import java.time.Clock;
import java.util.Map;
import org.springframework.stereotype.Component;

/** Trilha de auditoria: toda operação que altera dados grava quem fez, o quê e em qual registro. */
@Component
public class Audit {
    private final AuditLogRepository logs;
    private final Json json;
    private final Clock clock;

    public Audit(AuditLogRepository logs, Json json, Clock clock) {
        this.logs = logs;
        this.json = json;
        this.clock = clock;
    }

    public void record(String action, String entityId, String actor) {
        record(action, entityId, actor, Map.of());
    }

    public void record(String action, String entityId, String actor, Map<String, Object> detail) {
        AuditLog log = new AuditLog();
        log.setId(Hashing.newId());
        log.setAction(action);
        log.setEntityId(entityId == null ? "" : entityId);
        log.setActor(actor);
        log.setDetail(json.write(detail));
        log.setCreatedAt(clock.instant());
        logs.save(log);
    }
}
