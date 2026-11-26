package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.LoyaltyTransaction;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LoyaltyRepository extends JpaRepository<LoyaltyTransaction, String> {
    List<LoyaltyTransaction> findByCustomerId(String customerId);

    List<LoyaltyTransaction> findByCustomerIdIn(Collection<String> customerIds);

    boolean existsByAppointmentId(String appointmentId);
}
