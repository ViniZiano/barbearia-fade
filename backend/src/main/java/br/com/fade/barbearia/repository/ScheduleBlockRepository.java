package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.ScheduleBlock;
import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ScheduleBlockRepository extends JpaRepository<ScheduleBlock, String> {
    List<ScheduleBlock> findAllByOrderByStartAtAsc();

    List<ScheduleBlock> findByEndAtAfterOrderByStartAtAsc(Instant after);
}
