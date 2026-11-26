package br.com.fade.barbearia.domain;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * Limite de tentativas por chave em janela fixa (padrão 15 min), em memória.
 * Para várias instâncias, adicione também limite no proxy/WAF.
 */
public final class RateLimiter {
    private record Entry(int attempts, Instant expiresAt) {
    }

    private final Clock clock;
    private final Duration window;
    private final Map<String, Entry> entries = new HashMap<>();

    public RateLimiter(Clock clock, Duration window) {
        this.clock = clock;
        this.window = window;
    }

    public synchronized void check(String key, int max) {
        Instant now = clock.instant();
        if (entries.size() > 10_000) {
            entries.values().removeIf(e -> e.expiresAt().isBefore(now));
        }
        Entry current = entries.get(key);
        Entry next = current == null || current.expiresAt().isBefore(now)
                ? new Entry(1, now.plus(window))
                : new Entry(current.attempts() + 1, current.expiresAt());
        entries.put(key, next);
        if (next.attempts() > max) {
            throw new DomainException("Muitas tentativas. Aguarde alguns minutos.", 429);
        }
    }

    public synchronized void reset(String key) {
        entries.remove(key);
    }
}
