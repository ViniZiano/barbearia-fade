package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.WeeklyHours;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WeeklyHoursRepository extends JpaRepository<WeeklyHours, String> {
    Optional<WeeklyHours> findByProfessionalIdAndWeekday(String professionalId, int weekday);

    List<WeeklyHours> findByProfessionalIdOrderByWeekday(String professionalId);

    List<WeeklyHours> findAllByOrderByProfessionalIdAscWeekdayAsc();
}
