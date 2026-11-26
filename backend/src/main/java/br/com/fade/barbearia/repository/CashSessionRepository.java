package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.CashSession;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CashSessionRepository extends JpaRepository<CashSession, String> {
    Optional<CashSession> findByBusinessDate(LocalDate date);

    boolean existsByBusinessDate(LocalDate date);

    List<CashSession> findAllByOrderByBusinessDateDesc();
}
