package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.domain.WaitlistStatus;
import br.com.fade.barbearia.entity.WaitlistEntry;
import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WaitlistRepository extends JpaRepository<WaitlistEntry, String> {
    List<WaitlistEntry> findAllByOrderByCreatedAtAsc();

    List<WaitlistEntry> findTop50ByStatusAndConsentTrueAndDesiredDateGreaterThanEqualOrderByCreatedAtAsc(
            WaitlistStatus status, LocalDate date);
}
