package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.domain.DepositStatus;
import br.com.fade.barbearia.entity.DepositOrder;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DepositOrderRepository extends JpaRepository<DepositOrder, String> {
    Optional<DepositOrder> findFirstByAppointmentIdAndStatusOrderByCreatedAtDesc(String appointmentId, DepositStatus status);

    boolean existsByAppointmentIdAndStatus(String appointmentId, DepositStatus status);
}
