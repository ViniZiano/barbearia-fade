package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.ServicePackage;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ServicePackageRepository extends JpaRepository<ServicePackage, String> {
    List<ServicePackage> findAllByOrderByNameAsc();

    Optional<ServicePackage> findByIdAndActiveTrue(String id);
}
