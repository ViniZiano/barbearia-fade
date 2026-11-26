package br.com.fade.barbearia.security;

import br.com.fade.barbearia.domain.UserRole;
import br.com.fade.barbearia.web.Rows;
import java.util.Map;

/** Usuário autenticado na requisição (papel lido do banco, não das claims do token). */
public record CurrentUser(String id, String name, UserRole role) {
    public boolean isAdmin() {
        return role == UserRole.ADMIN;
    }

    /** Formato de {@code GET /api/me}: o papel em minúsculas ("admin"). */
    public Map<String, Object> view() {
        return Rows.of("id", id, "name", name, "role", role.name().toLowerCase());
    }
}
