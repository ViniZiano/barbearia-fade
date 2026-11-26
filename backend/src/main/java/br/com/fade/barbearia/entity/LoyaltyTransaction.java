package br.com.fade.barbearia.entity;

import br.com.fade.barbearia.domain.LoyaltyKind;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "loyalty_transactions", indexes = {@Index(name = "idx_loyalty_transactions_customer_id", columnList = "customer_id")})
public class LoyaltyTransaction {
    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "customer_id", nullable = false, length = 64)
    private String customerId;

    @Column(name = "appointment_id", unique = true, length = 64)
    private String appointmentId;

    @Enumerated(EnumType.STRING)
    @Column(name = "kind", nullable = false, length = 20)
    private LoyaltyKind kind;

    @Column(name = "benefit", length = 200)
    private String benefit;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public LoyaltyTransaction() {
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getCustomerId() {
        return customerId;
    }

    public void setCustomerId(String customerId) {
        this.customerId = customerId;
    }

    public String getAppointmentId() {
        return appointmentId;
    }

    public void setAppointmentId(String appointmentId) {
        this.appointmentId = appointmentId;
    }

    public LoyaltyKind getKind() {
        return kind;
    }

    public void setKind(LoyaltyKind kind) {
        this.kind = kind;
    }

    public String getBenefit() {
        return benefit;
    }

    public void setBenefit(String benefit) {
        this.benefit = benefit;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
