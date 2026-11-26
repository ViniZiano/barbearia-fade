package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.AutomationSettings;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AutomationSettingsRepository extends JpaRepository<AutomationSettings, Integer> {
}
