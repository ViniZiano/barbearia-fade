package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.Notification;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NotificationRepository extends JpaRepository<Notification, String> {
    List<Notification> findTop50ByOrderByCreatedAtDesc();

    List<Notification> findTop50ByReadAtIsNullOrderByCreatedAtDesc();

    List<Notification> findByReadAtIsNull();

    long countByReadAtIsNull();

    boolean existsByDedupeKey(String dedupeKey);
    List<Notification> findByAppointmentId(String appointmentId);
}
