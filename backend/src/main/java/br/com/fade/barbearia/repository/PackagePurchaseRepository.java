package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.PackagePurchase;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PackagePurchaseRepository extends JpaRepository<PackagePurchase, String> {
    Optional<PackagePurchase> findByIdempotencyKey(String key);

    List<PackagePurchase> findByCustomerIdOrderByCreatedAtDesc(String customerId);

    List<PackagePurchase> findTop100ByOrderByCreatedAtDesc();
}
