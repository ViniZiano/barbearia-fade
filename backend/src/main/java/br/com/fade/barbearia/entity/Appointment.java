package br.com.fade.barbearia.entity;

import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.domain.Attendance;
import br.com.fade.barbearia.domain.BookingSource;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "appointments", indexes = {@Index(name = "idx_appointments_start_at", columnList = "start_at"), @Index(name = "idx_appointments_customer_id", columnList = "customer_id"), @Index(name = "idx_appointments_professional_id_start_at", columnList = "professional_id, start_at")})
public class Appointment {
    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "professional_id", nullable = false, length = 64)
    private String professionalId;

    @Column(name = "customer_id", nullable = false, length = 64)
    private String customerId;

    @Column(name = "start_at", nullable = false)
    private Instant startAt;

    @Column(name = "end_at", nullable = false)
    private Instant endAt;

    @Column(name = "occupied_until", nullable = false)
    private Instant occupiedUntil;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private AppointmentStatus status;

    @Enumerated(EnumType.STRING)
    @Column(name = "attendance", nullable = false, length = 20)
    private Attendance attendance;

    @Column(name = "total")
    private int total;

    @Column(name = "discount")
    private int discount;

    @Column(name = "notes", nullable = false, length = 1000)
    private String notes;

    @Enumerated(EnumType.STRING)
    @Column(name = "source", nullable = false, length = 20)
    private BookingSource source;

    @Column(name = "token_hash", nullable = false, unique = true, length = 64)
    private String tokenHash;

    @Column(name = "token_expires", nullable = false)
    private Instant tokenExpires;

    @Column(name = "contact_name", length = 100)
    private String contactName;

    @Column(name = "contact_phone", length = 20)
    private String contactPhone;

    @Column(name = "contact_email", length = 200)
    private String contactEmail;

    @Column(name = "contact_communication")
    private boolean contactCommunication;

    @Column(name = "commission_basis_points")
    private int commissionBasisPoints;

    @Column(name = "recurrence_id", length = 64)
    private String recurrenceId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public Appointment() {
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getProfessionalId() {
        return professionalId;
    }

    public void setProfessionalId(String professionalId) {
        this.professionalId = professionalId;
    }

    public String getCustomerId() {
        return customerId;
    }

    public void setCustomerId(String customerId) {
        this.customerId = customerId;
    }

    public Instant getStartAt() {
        return startAt;
    }

    public void setStartAt(Instant startAt) {
        this.startAt = startAt;
    }

    public Instant getEndAt() {
        return endAt;
    }

    public void setEndAt(Instant endAt) {
        this.endAt = endAt;
    }

    public Instant getOccupiedUntil() {
        return occupiedUntil;
    }

    public void setOccupiedUntil(Instant occupiedUntil) {
        this.occupiedUntil = occupiedUntil;
    }

    public AppointmentStatus getStatus() {
        return status;
    }

    public void setStatus(AppointmentStatus status) {
        this.status = status;
    }

    public Attendance getAttendance() {
        return attendance;
    }

    public void setAttendance(Attendance attendance) {
        this.attendance = attendance;
    }

    public int getTotal() {
        return total;
    }

    public void setTotal(int total) {
        this.total = total;
    }

    public int getDiscount() {
        return discount;
    }

    public void setDiscount(int discount) {
        this.discount = discount;
    }

    public String getNotes() {
        return notes;
    }

    public void setNotes(String notes) {
        this.notes = notes;
    }

    public BookingSource getSource() {
        return source;
    }

    public void setSource(BookingSource source) {
        this.source = source;
    }

    public String getTokenHash() {
        return tokenHash;
    }

    public void setTokenHash(String tokenHash) {
        this.tokenHash = tokenHash;
    }

    public Instant getTokenExpires() {
        return tokenExpires;
    }

    public void setTokenExpires(Instant tokenExpires) {
        this.tokenExpires = tokenExpires;
    }

    public String getContactName() {
        return contactName;
    }

    public void setContactName(String contactName) {
        this.contactName = contactName;
    }

    public String getContactPhone() {
        return contactPhone;
    }

    public void setContactPhone(String contactPhone) {
        this.contactPhone = contactPhone;
    }

    public String getContactEmail() {
        return contactEmail;
    }

    public void setContactEmail(String contactEmail) {
        this.contactEmail = contactEmail;
    }

    public boolean isContactCommunication() {
        return contactCommunication;
    }

    public void setContactCommunication(boolean contactCommunication) {
        this.contactCommunication = contactCommunication;
    }

    public int getCommissionBasisPoints() {
        return commissionBasisPoints;
    }

    public void setCommissionBasisPoints(int commissionBasisPoints) {
        this.commissionBasisPoints = commissionBasisPoints;
    }

    public String getRecurrenceId() {
        return recurrenceId;
    }

    public void setRecurrenceId(String recurrenceId) {
        this.recurrenceId = recurrenceId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
