package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.domain.MessageStatus;
import br.com.fade.barbearia.entity.OutboundMessage;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OutboundMessageRepository extends JpaRepository<OutboundMessage, String> {
    List<OutboundMessage> findTop30ByOrderByCreatedAtDesc();

    boolean existsByDedupeKey(String dedupeKey);

    Optional<OutboundMessage> findFirstByStatusAndDueAtLessThanEqualOrderByDueAtAsc(MessageStatus status, Instant now);

    List<OutboundMessage> findByStatusIn(Collection<MessageStatus> statuses);

    List<OutboundMessage> findByStatusAndDueAtBefore(MessageStatus status, Instant before);

    long countByStatus(MessageStatus status);
    List<OutboundMessage> findByAppointmentId(String appointmentId);
}
