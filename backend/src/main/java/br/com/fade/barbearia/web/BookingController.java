package br.com.fade.barbearia.web;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.RateLimiter;
import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.security.Auth;
import br.com.fade.barbearia.security.CurrentUser;
import br.com.fade.barbearia.service.BookingService;
import br.com.fade.barbearia.service.Json;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Agendamento público: horários, reserva, link pessoal da reserva e lista de espera. */
@RestController
@RequestMapping("/api")
public class BookingController {
    private final BookingService booking;
    private final RateLimiter limiter;
    private final Json json;

    public BookingController(BookingService booking, RateLimiter limiter, Json json) {
        this.booking = booking;
        this.limiter = limiter;
        this.json = json;
    }

    /** Horários livres. Com {@code exclude} (remarcação pelo painel) exige administrador. */
    @GetMapping("/slots")
    public Map<String, Object> slots(
            @RequestParam(value = "date", defaultValue = "") String date,
            @RequestParam(value = "services", defaultValue = "") String services,
            @RequestParam(value = "exclude", required = false) String exclude,
            @RequestParam(value = "professional", defaultValue = "ph") String professional,
            HttpServletRequest request) {
        if (exclude != null && !exclude.isBlank() && Auth.current(request).isEmpty()) {
            throw DomainException.unauthorized("Entre para remarcar pelo painel.");
        }
        List<String> ids = Arrays.stream(services.split(",")).filter(s -> !s.isBlank()).toList();
        List<String> slots = booking.slots(
                TimeUtil.parseDate(date), ids, exclude == null || exclude.isBlank() ? null : exclude, professional);
        return Rows.of("slots", slots);
    }

    @GetMapping("/reservation")
    public Map<String, Object> reservation(@RequestParam(value = "token", defaultValue = "") String token) {
        limiter.check("token-global", 1000);
        return booking.reservation(token);
    }

    @PostMapping("/reservation")
    public Map<String, Object> changeReservation(@RequestBody String raw) {
        limiter.check("reservation-mutation-global", 300);
        return booking.changeViaLink(Payload.parse(json.mapper(), raw));
    }

    @PostMapping("/book")
    public ResponseEntity<Map<String, Object>> book(@RequestBody String raw, HttpServletRequest request) {
        Payload p = Payload.parse(json.mapper(), raw);
        limiter.check("booking-global", 500);
        limiter.check("booking:" + Hashing.sha256(p.text("phone", 40, "")), 15);
        String actor = Auth.current(request).map(CurrentUser::id).orElse("visitor");
        return ResponseEntity.status(201).body(booking.book(p, actor));
    }

    @PostMapping("/waitlist")
    public ResponseEntity<Map<String, Object>> waitlist(@RequestBody String raw) {
        limiter.check("waitlist-global", 200);
        return ResponseEntity.status(201).body(booking.joinWaitlist(Payload.parse(json.mapper(), raw)));
    }
}
