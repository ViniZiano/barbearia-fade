package br.com.fade.barbearia.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "professionals")
public class Professional {
    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "name", nullable = false, length = 100)
    private String name;

    @Column(name = "specialty", nullable = false, length = 100)
    private String specialty;

    @Column(name = "active")
    private boolean active;

    @Column(name = "commission_basis_points")
    private int commissionBasisPoints;

    public Professional() {
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getSpecialty() {
        return specialty;
    }

    public void setSpecialty(String specialty) {
        this.specialty = specialty;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public int getCommissionBasisPoints() {
        return commissionBasisPoints;
    }

    public void setCommissionBasisPoints(int commissionBasisPoints) {
        this.commissionBasisPoints = commissionBasisPoints;
    }
}
