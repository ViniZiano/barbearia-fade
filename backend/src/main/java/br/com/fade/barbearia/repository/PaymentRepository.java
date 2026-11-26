package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.Payment;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PaymentRepository extends JpaRepository<Payment, String> {
    List<Payment> findByAppointmentIdIn(Collection<String> appointmentIds);

    List<Payment> findByAppointmentId(String appointmentId);

    List<Payment> findByReceivedAtGreaterThanEqualAndReceivedAtLessThanOrderByReceivedAtDesc(Instant from, Instant to);

    Optional<Payment> findByPackagePurchaseId(String packagePurchaseId);

    Optional<Payment> findByIdempotencyKey(String key);

    List<Payment> findByIdempotencyKeyStartingWith(String keyPrefix);

    boolean existsByIdempotencyKey(String key);
}
