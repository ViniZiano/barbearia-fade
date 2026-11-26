package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.ContactHistory;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ContactHistoryRepository extends JpaRepository<ContactHistory, String> {
    List<ContactHistory> findTop10ByCustomerIdOrderByCreatedAtDesc(String customerId);

    List<ContactHistory> findByCustomerIdOrderByCreatedAtDesc(String customerId);

    List<ContactHistory> findByCustomerIdIn(Collection<String> customerIds);

    void deleteByCustomerId(String customerId);
}
