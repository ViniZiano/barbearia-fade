package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.Professional;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProfessionalRepository extends JpaRepository<Professional, String> {
    List<Professional> findAllByOrderByNameAsc();

    List<Professional> findByActiveTrueOrderByNameAsc();

    Optional<Professional> findByIdAndActiveTrue(String id);
}
