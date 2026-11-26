package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.PackageRedemption;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PackageRedemptionRepository extends JpaRepository<PackageRedemption, String> {
    long countByPurchaseId(String purchaseId);

    List<PackageRedemption> findByPurchaseIdIn(Collection<String> purchaseIds);

    List<PackageRedemption> findByAppointmentIdIn(Collection<String> appointmentIds);

    boolean existsByAppointmentItemId(String appointmentItemId);
}
