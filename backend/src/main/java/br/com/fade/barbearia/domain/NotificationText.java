package br.com.fade.barbearia.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Títulos e frases das notificações internas, no mesmo texto do site
 * ({@code notification-model.ts}): "Fulano reservou Corte para amanhã às 14:00."
 */
public final class NotificationText {
    private static final Locale PT_BR = Locale.forLanguageTag("pt-BR");
    private static final DateTimeFormatter DAY_MONTH = DateTimeFormatter.ofPattern("d 'de' MMMM", PT_BR);
    private static final DateTimeFormatter DAY_MONTH_YEAR = DateTimeFormatter.ofPattern("d 'de' MMMM 'de' yyyy", PT_BR);
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm");

    private static final Map<String, String> TITLES = Map.of(
            "booking_created", "Novo agendamento",
            "booking_pending", "Agendamento aguardando confirmação",
            "booking_cancelled", "Agendamento cancelado",
            "booking_rescheduled", "Agendamento remarcado",
            "slot_released", "Horário liberado",
            "upcoming", "Atendimento próximo",
            "payment_pending", "Pagamento pendente");

    private NotificationText() {
    }

    public static String title(String kind) {
        return TITLES.getOrDefault(kind, "Atualização da agenda");
    }

    /** "hoje às 14:00", "amanhã às 09:30" ou "3 de dezembro às 10:00". */
    public static String when(Instant at, ZoneId zone, Instant now) {
        LocalDate day = at.atZone(zone).toLocalDate();
        LocalDate today = now.atZone(zone).toLocalDate();
        String label;
        if (day.equals(today)) {
            label = "hoje";
        } else if (day.equals(today.plusDays(1))) {
            label = "amanhã";
        } else {
            label = day.getYear() == today.getYear() ? DAY_MONTH.format(day) : DAY_MONTH_YEAR.format(day);
        }
        return label + " às " + CLOCK.format(at.atZone(zone));
    }

    public static String describe(
            String kind,
            String customer,
            List<String> services,
            Instant start,
            Instant previousStart,
            boolean slotFreed,
            ZoneId zone,
            Instant now) {
        String service = String.join(" + ", services);
        String when = when(start, zone, now);
        return switch (kind) {
            case "booking_created", "booking_pending" -> customer + " reservou " + service + " para " + when + ".";
            case "booking_cancelled" ->
                customer + " cancelou " + service + " de " + when + "." + (slotFreed ? " Horário liberado." : "");
            case "booking_rescheduled" ->
                customer + ": " + service + " "
                        + (previousStart != null
                                ? "mudou de " + when(previousStart, zone, now) + " para " + when
                                : "foi remarcado para " + when)
                        + ".";
            case "slot_released" -> service + " de " + customer + ", " + when + ": horário liberado. Consulte a agenda.";
            case "upcoming" -> customer + " tem " + service + " " + when + ".";
            case "payment_pending" ->
                customer + ": " + service + " de " + when + " está com pagamento pendente.";
            default -> customer + " · " + service + " · " + when + ".";
        };
    }
}
