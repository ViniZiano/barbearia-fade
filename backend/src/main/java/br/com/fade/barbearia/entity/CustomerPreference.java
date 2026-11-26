package br.com.fade.barbearia.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "customer_preferences")
public class CustomerPreference {
    @Id
    @Column(name = "customer_id", length = 64)
    private String customerId;

    @Column(name = "clipper", nullable = false, length = 100)
    private String clipper;

    @Column(name = "finish", nullable = false, length = 200)
    private String finish;

    @Column(name = "preferences", nullable = false, length = 2000)
    private String preferences;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public CustomerPreference() {
    }

    public String getCustomerId() {
        return customerId;
    }

    public void setCustomerId(String customerId) {
        this.customerId = customerId;
    }

    public String getClipper() {
        return clipper;
    }

    public void setClipper(String clipper) {
        this.clipper = clipper;
    }

    public String getFinish() {
        return finish;
    }

    public void setFinish(String finish) {
        this.finish = finish;
    }

    public String getPreferences() {
        return preferences;
    }

    public void setPreferences(String preferences) {
        this.preferences = preferences;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
