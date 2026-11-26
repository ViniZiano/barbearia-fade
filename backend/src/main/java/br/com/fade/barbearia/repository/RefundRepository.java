package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.Refund;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RefundRepository extends JpaRepository<Refund, String> {
    List<Refund> findByPaymentIdIn(Collection<String> paymentIds);

    List<Refund> findByPaymentId(String paymentId);

    List<Refund> findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(Instant from, Instant to);

    Optional<Refund> findByIdempotencyKey(String key);
}
