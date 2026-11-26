package br.com.fade.barbearia.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "settings")
public class BarbershopSettings {
    @Id
    @Column(name = "id")
    private Integer id;

    @Column(name = "name", nullable = false, length = 100)
    private String name;

    @Column(name = "professional", nullable = false, length = 100)
    private String professional;

    @Column(name = "phone", nullable = false, length = 30)
    private String phone;

    @Column(name = "address", nullable = false, length = 300)
    private String address;

    @Column(name = "timezone", nullable = false, length = 60)
    private String timezone;

    @Column(name = "opening")
    private int opening;

    @Column(name = "closing")
    private int closing;

    @Column(name = "break_start")
    private int breakStart;

    @Column(name = "break_end")
    private int breakEnd;

    @Column(name = "closed_days", nullable = false, length = 30)
    private String closedDays;

    @Column(name = "slot_step")
    private int slotStep;

    @Column(name = "min_notice")
    private int minNotice;

    @Column(name = "horizon")
    private int horizon;

    @Column(name = "cancellation_hours")
    private int cancellationHours;

    @Column(name = "require_confirmation")
    private boolean requireConfirmation;

    @Column(name = "monthly_goal")
    private int monthlyGoal;

    @Column(name = "loyalty_visits")
    private int loyaltyVisits;

    @Column(name = "loyalty_benefit", nullable = false, length = 200)
    private String loyaltyBenefit;

    public BarbershopSettings() {
    }

    public Integer getId() {
        return id;
    }

    public void setId(Integer id) {
        this.id = id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getProfessional() {
        return professional;
    }

    public void setProfessional(String professional) {
        this.professional = professional;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = phone;
    }

    public String getAddress() {
        return address;
    }

    public void setAddress(String address) {
        this.address = address;
    }

    public String getTimezone() {
        return timezone;
    }

    public void setTimezone(String timezone) {
        this.timezone = timezone;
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

    public String getClosedDays() {
        return closedDays;
    }

    public void setClosedDays(String closedDays) {
        this.closedDays = closedDays;
    }

    public int getSlotStep() {
        return slotStep;
    }

    public void setSlotStep(int slotStep) {
        this.slotStep = slotStep;
    }

    public int getMinNotice() {
        return minNotice;
    }

    public void setMinNotice(int minNotice) {
        this.minNotice = minNotice;
    }

    public int getHorizon() {
        return horizon;
    }

    public void setHorizon(int horizon) {
        this.horizon = horizon;
    }

    public int getCancellationHours() {
        return cancellationHours;
    }

    public void setCancellationHours(int cancellationHours) {
        this.cancellationHours = cancellationHours;
    }

    public boolean isRequireConfirmation() {
        return requireConfirmation;
    }

    public void setRequireConfirmation(boolean requireConfirmation) {
        this.requireConfirmation = requireConfirmation;
    }

    public int getMonthlyGoal() {
        return monthlyGoal;
    }

    public void setMonthlyGoal(int monthlyGoal) {
        this.monthlyGoal = monthlyGoal;
    }

    public int getLoyaltyVisits() {
        return loyaltyVisits;
    }

    public void setLoyaltyVisits(int loyaltyVisits) {
        this.loyaltyVisits = loyaltyVisits;
    }

    public String getLoyaltyBenefit() {
        return loyaltyBenefit;
    }

    public void setLoyaltyBenefit(String loyaltyBenefit) {
        this.loyaltyBenefit = loyaltyBenefit;
    }
}
