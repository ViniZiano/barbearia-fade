package br.com.fade.barbearia.entity;

import br.com.fade.barbearia.domain.PaymentMethod;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "payments", indexes = {@Index(name = "idx_payments_appointment_id", columnList = "appointment_id"), @Index(name = "idx_payments_received_at", columnList = "received_at")})
public class Payment {
    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "appointment_id", length = 64)
    private String appointmentId;

    @Column(name = "package_purchase_id", unique = true, length = 64)
    private String packagePurchaseId;

    @Column(name = "amount")
    private int amount;

    @Enumerated(EnumType.STRING)
    @Column(name = "method", nullable = false, length = 20)
    private PaymentMethod method;

    @Column(name = "received_at", nullable = false)
    private Instant receivedAt;

    @Column(name = "user_id", nullable = false, length = 64)
    private String userId;

    @Column(name = "idempotency_key", nullable = false, unique = true, length = 140)
    private String idempotencyKey;

    public Payment() {
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getAppointmentId() {
        return appointmentId;
    }

    public void setAppointmentId(String appointmentId) {
        this.appointmentId = appointmentId;
    }

    public String getPackagePurchaseId() {
        return packagePurchaseId;
    }

    public void setPackagePurchaseId(String packagePurchaseId) {
        this.packagePurchaseId = packagePurchaseId;
    }

    public int getAmount() {
        return amount;
    }

    public void setAmount(int amount) {
        this.amount = amount;
    }

    public PaymentMethod getMethod() {
        return method;
    }

    public void setMethod(PaymentMethod method) {
        this.method = method;
    }

    public Instant getReceivedAt() {
        return receivedAt;
    }

    public void setReceivedAt(Instant receivedAt) {
        this.receivedAt = receivedAt;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getIdempotencyKey() {
        return idempotencyKey;
    }

    public void setIdempotencyKey(String idempotencyKey) {
        this.idempotencyKey = idempotencyKey;
    }
}
