package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.BarberService;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BarberServiceRepository extends JpaRepository<BarberService, String> {
    List<BarberService> findAllByOrderByNameAsc();

    List<BarberService> findByActiveTrueOrderByPriceAsc();

    List<BarberService> findByActiveTrueAndIdIn(Collection<String> ids);
}
