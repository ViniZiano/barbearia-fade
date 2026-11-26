package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.CashAdjustment;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CashAdjustmentRepository extends JpaRepository<CashAdjustment, String> {
    List<CashAdjustment> findAllByOrderByCreatedAtDesc();
}
