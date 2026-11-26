package br.com.fade.barbearia.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "cash_sessions")
public class CashSession {
    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "business_date", nullable = false, unique = true)
    private LocalDate businessDate;

    @Column(name = "opening")
    private long opening;

    @Column(name = "withdrawals")
    private long withdrawals;

    @Column(name = "expected")
    private long expected;

    @Column(name = "counted")
    private long counted;

    @Column(name = "difference")
    private long difference;

    @Column(name = "notes", nullable = false, length = 1000)
    private String notes;

    @Column(name = "received")
    private long received;

    @Column(name = "refunds")
    private long refunds;

    @Column(name = "expenses")
    private long expenses;

    @Column(name = "cash_in")
    private long cashIn;

    @Column(name = "cash_refunds")
    private long cashRefunds;

    @Column(name = "cash_expenses")
    private long cashExpenses;

    @Column(name = "method_pix")
    private long methodPix;

    @Column(name = "method_cash")
    private long methodCash;

    @Column(name = "method_debit")
    private long methodDebit;

    @Column(name = "method_credit")
    private long methodCredit;

    @Column(name = "method_other")
    private long methodOther;

    @Column(name = "user_id", nullable = false, length = 64)
    private String userId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public CashSession() {
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public LocalDate getBusinessDate() {
        return businessDate;
    }

    public void setBusinessDate(LocalDate businessDate) {
        this.businessDate = businessDate;
    }

    public long getOpening() {
        return opening;
    }

    public void setOpening(long opening) {
        this.opening = opening;
    }

    public long getWithdrawals() {
        return withdrawals;
    }

    public void setWithdrawals(long withdrawals) {
        this.withdrawals = withdrawals;
    }

    public long getExpected() {
        return expected;
    }

    public void setExpected(long expected) {
        this.expected = expected;
    }

    public long getCounted() {
        return counted;
    }

    public void setCounted(long counted) {
        this.counted = counted;
    }

    public long getDifference() {
        return difference;
    }

    public void setDifference(long difference) {
        this.difference = difference;
    }

    public String getNotes() {
        return notes;
    }

    public void setNotes(String notes) {
        this.notes = notes;
    }

    public long getReceived() {
        return received;
    }

    public void setReceived(long received) {
        this.received = received;
    }

    public long getRefunds() {
        return refunds;
    }

    public void setRefunds(long refunds) {
        this.refunds = refunds;
    }

    public long getExpenses() {
        return expenses;
    }

    public void setExpenses(long expenses) {
        this.expenses = expenses;
    }

    public long getCashIn() {
        return cashIn;
    }

    public void setCashIn(long cashIn) {
        this.cashIn = cashIn;
    }

    public long getCashRefunds() {
        return cashRefunds;
    }

    public void setCashRefunds(long cashRefunds) {
        this.cashRefunds = cashRefunds;
    }

    public long getCashExpenses() {
        return cashExpenses;
    }

    public void setCashExpenses(long cashExpenses) {
        this.cashExpenses = cashExpenses;
    }

    public long getMethodPix() {
        return methodPix;
    }

    public void setMethodPix(long methodPix) {
        this.methodPix = methodPix;
    }

    public long getMethodCash() {
        return methodCash;
    }

    public void setMethodCash(long methodCash) {
        this.methodCash = methodCash;
    }

    public long getMethodDebit() {
        return methodDebit;
    }

    public void setMethodDebit(long methodDebit) {
        this.methodDebit = methodDebit;
    }

    public long getMethodCredit() {
        return methodCredit;
    }

    public void setMethodCredit(long methodCredit) {
        this.methodCredit = methodCredit;
    }

    public long getMethodOther() {
        return methodOther;
    }

    public void setMethodOther(long methodOther) {
        this.methodOther = methodOther;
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
