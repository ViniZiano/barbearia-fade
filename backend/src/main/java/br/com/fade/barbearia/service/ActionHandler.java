package br.com.fade.barbearia.service;

import br.com.fade.barbearia.web.Payload;
import java.util.Map;
import java.util.Set;

/**
 * Serviço que trata ações administrativas ({@code POST /api/action {action, payload}}), como no site.
 * O {@link AdminActionService} reúne todos os handlers, abre uma transação, trava a agenda e despacha pelo
 * nome completo da ação (ex.: {@code "payment"}, {@code "growth.professional"}).
 */
public interface ActionHandler {
    /** Nomes completos das ações tratadas por este serviço. */
    Set<String> actions();

    /** Executa a ação dentro da transação do dispatcher; lança {@code DomainException} em caso de erro. */
    Map<String, Object> handle(String action, Payload payload, String actor);
}
