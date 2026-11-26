package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.entity.Appointment;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AppointmentRepository extends JpaRepository<Appointment, String> {
    Optional<Appointment> findByTokenHashAndTokenExpiresAfter(String tokenHash, Instant now);

    List<Appointment> findByCustomerIdOrderByStartAtDesc(String customerId);

    List<Appointment> findByCustomerIdAndStatusOrderByStartAtAsc(String customerId, AppointmentStatus status);

    @Query("select a from Appointment a where a.startAt >= :from and a.startAt < :to order by a.startAt")
    List<Appointment> findInRange(@Param("from") Instant from, @Param("to") Instant to);

    List<Appointment> findByStatusInAndStartAtAfter(Collection<AppointmentStatus> statuses, Instant after);

    List<Appointment> findByStatusInAndStartAtBetween(
            Collection<AppointmentStatus> statuses, Instant from, Instant to);

    List<Appointment> findByProfessionalIdAndStatusInAndStartAtAfter(
            String professionalId, Collection<AppointmentStatus> statuses, Instant after);

    boolean existsByCustomerIdAndStatusIn(String customerId, Collection<AppointmentStatus> statuses);

    List<Appointment> findByCustomerId(String customerId);
    List<Appointment> findAllByOrderByStartAtAsc();
    List<Appointment> findByStatusInAndStartAtAfterAndStartAtLessThanEqual(Collection<AppointmentStatus> statuses, Instant after, Instant until);
    List<Appointment> findByCustomerIdOrderByStartAtAsc(String customerId);

    @Query("select a.customerId as customerId, max(a.startAt) as lastVisit, count(a) as visits "
            + "from Appointment a where a.status = :status group by a.customerId")
    List<VisitAggregate> visitAggregates(@Param("status") AppointmentStatus status);

    interface VisitAggregate {
        String getCustomerId();

        Instant getLastVisit();

        long getVisits();
    }
}
