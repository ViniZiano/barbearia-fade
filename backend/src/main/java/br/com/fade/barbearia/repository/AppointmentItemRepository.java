package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.AppointmentItem;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AppointmentItemRepository extends JpaRepository<AppointmentItem, String> {
    List<AppointmentItem> findByAppointmentIdIn(Collection<String> appointmentIds);

    List<AppointmentItem> findByAppointmentId(String appointmentId);
}
