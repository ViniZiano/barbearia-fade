package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.BarbershopSettings;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface SettingsRepository extends JpaRepository<BarbershopSettings, Integer> {
    /** Bloqueio pessimista da linha única de configurações: serializa as operações da barbearia. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from BarbershopSettings s where s.id = 1")
    Optional<BarbershopSettings> lockSingleton();
}
