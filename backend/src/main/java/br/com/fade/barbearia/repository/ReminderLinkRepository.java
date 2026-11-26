package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.ReminderLink;
import java.time.Instant;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ReminderLinkRepository extends JpaRepository<ReminderLink, String> {
    Optional<ReminderLink> findByTokenHashAndExpiresAtAfter(String tokenHash, Instant now);

    void deleteByAppointmentId(String appointmentId);
}
