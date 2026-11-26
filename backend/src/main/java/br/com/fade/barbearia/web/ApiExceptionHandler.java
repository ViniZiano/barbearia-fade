package br.com.fade.barbearia.web;

import br.com.fade.barbearia.domain.DomainException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Erros no formato do site: {@code {"error": "mensagem"}} com o status HTTP adequado. */
@RestControllerAdvice
public class ApiExceptionHandler {
    private static final Logger LOG = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(DomainException.class)
    public ResponseEntity<java.util.Map<String, Object>> domain(DomainException e) {
        return ResponseEntity.status(e.status()).body(Rows.of("error", e.getMessage()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<java.util.Map<String, Object>> unexpected(Exception e) {
        String message = e.getMessage() == null ? "" : e.getMessage().toLowerCase();
        if (message.contains("constraint") || message.contains("duplicate")) {
            return ResponseEntity.status(409)
                    .body(Rows.of("error", "Este registro já existe ou conflita com outro. Atualize os dados e tente novamente."));
        }
        LOG.error("Falha de operação: {}", e.getClass().getSimpleName(), e);
        return ResponseEntity.status(500)
                .body(Rows.of("error", "Não foi possível concluir a operação. Tente novamente."));
    }
}
