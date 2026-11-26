package br.com.fade.barbearia.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "cash_adjustments")
public class CashAdjustment {
    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "cash_session_id", nullable = false, length = 64)
    private String cashSessionId;

    @Column(name = "amount")
    private int amount;

    @Column(name = "reason", nullable = false, length = 300)
    private String reason;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "user_id", nullable = false, length = 64)
    private String userId;

    public CashAdjustment() {
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getCashSessionId() {
        return cashSessionId;
    }

    public void setCashSessionId(String cashSessionId) {
        this.cashSessionId = cashSessionId;
    }

    public int getAmount() {
        return amount;
    }

    public void setAmount(int amount) {
        this.amount = amount;
    }

    public String getReason() {
        return reason;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }
}
