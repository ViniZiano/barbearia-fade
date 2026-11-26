package br.com.fade.barbearia.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

@Entity
@Table(name = "weekly_hours", uniqueConstraints = {@UniqueConstraint(name = "uq_weekly_hours_professional_id_weekday", columnNames = {"professional_id", "weekday"})})
public class WeeklyHours {
    @Id
    @Column(name = "id", length = 100)
    private String id;

    @Column(name = "professional_id", nullable = false, length = 64)
    private String professionalId;

    @Column(name = "weekday")
    private int weekday;

    @Column(name = "closed")
    private boolean closed;

    @Column(name = "opening")
    private int opening;

    @Column(name = "closing")
    private int closing;

    @Column(name = "break_start")
    private int breakStart;

    @Column(name = "break_end")
    private int breakEnd;

    public WeeklyHours() {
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

    public int getWeekday() {
        return weekday;
    }

    public void setWeekday(int weekday) {
        this.weekday = weekday;
    }

    public boolean isClosed() {
        return closed;
    }

    public void setClosed(boolean closed) {
        this.closed = closed;
    }

    public int getOpening() {
        return opening;
    }

    public void setOpening(int opening) {
        this.opening = opening;
    }

    public int getClosing() {
        return closing;
    }

    public void setClosing(int closing) {
        this.closing = closing;
    }

    public int getBreakStart() {
        return breakStart;
    }

    public void setBreakStart(int breakStart) {
        this.breakStart = breakStart;
    }

    public int getBreakEnd() {
        return breakEnd;
    }

    public void setBreakEnd(int breakEnd) {
        this.breakEnd = breakEnd;
    }
}
