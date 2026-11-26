package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.ScheduleOccupancy;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ScheduleOccupancyRepository extends JpaRepository<ScheduleOccupancy, String> {
    List<ScheduleOccupancy> findByProfessionalIdAndStartAtBeforeAndEndAtAfter(
            String professionalId, Instant before, Instant after);

    Optional<ScheduleOccupancy> findByAppointmentId(String appointmentId);

    void deleteByAppointmentId(String appointmentId);

    void deleteByBlockId(String blockId);
}
