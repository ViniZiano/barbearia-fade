package br.com.fade.barbearia.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "package_redemptions", indexes = {@Index(name = "idx_package_redemptions_purchase_id", columnList = "purchase_id"), @Index(name = "idx_package_redemptions_appointment_id", columnList = "appointment_id")})
public class PackageRedemption {
    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "purchase_id", nullable = false, length = 64)
    private String purchaseId;

    @Column(name = "appointment_id", nullable = false, length = 64)
    private String appointmentId;

    @Column(name = "appointment_item_id", nullable = false, unique = true, length = 64)
    private String appointmentItemId;

    @Column(name = "amount")
    private int amount;

    @Column(name = "user_id", nullable = false, length = 64)
    private String userId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public PackageRedemption() {
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getPurchaseId() {
        return purchaseId;
    }

    public void setPurchaseId(String purchaseId) {
        this.purchaseId = purchaseId;
    }

    public String getAppointmentId() {
        return appointmentId;
    }

    public void setAppointmentId(String appointmentId) {
        this.appointmentId = appointmentId;
    }

    public String getAppointmentItemId() {
        return appointmentItemId;
    }

    public void setAppointmentItemId(String appointmentItemId) {
        this.appointmentItemId = appointmentItemId;
    }

    public int getAmount() {
        return amount;
    }

    public void setAmount(int amount) {
        this.amount = amount;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
