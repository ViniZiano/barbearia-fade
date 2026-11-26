package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.CustomerPreference;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CustomerPreferenceRepository extends JpaRepository<CustomerPreference, String> {
}
