package br.com.fade.barbearia.repository;

import br.com.fade.barbearia.entity.Customer;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CustomerRepository extends JpaRepository<Customer, String> {
    Optional<Customer> findByPhone(String phone);

    boolean existsByPhoneAndIdNot(String phone, String id);

    List<Customer> findAllByOrderByNameAsc();

    @Query("select c from Customer c where lower(c.name) like lower(concat('%', :text, '%')) "
            + "or (:digits <> '' and c.phone like concat('%', :digits, '%')) order by c.name")
    List<Customer> search(@Param("text") String text, @Param("digits") String digits);
}
