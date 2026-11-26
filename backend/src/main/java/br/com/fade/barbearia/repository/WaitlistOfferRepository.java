package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.WaitlistOffer;
import java.time.Instant;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WaitlistOfferRepository extends JpaRepository<WaitlistOffer, String> {
    Optional<WaitlistOffer> findByTokenHash(String tokenHash);

    boolean existsByWaitlistIdAndExpiresAtAfter(String waitlistId, Instant now);

    boolean existsByWaitlistIdAndStartAt(String waitlistId, Instant startAt);
}
