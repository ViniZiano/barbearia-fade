package br.com.fade.barbearia.domain;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Recuperação de clientes e frequência de visitas. */
public final class RetentionMath {
    private RetentionMath() {
    }

    /** O cliente "não voltou" quando a última visita concluída foi há pelo menos {@code days} dias. */
    public static boolean isLapsed(LocalDate lastVisit, LocalDate today, int days) {
        return !lastVisit.isAfter(today.minusDays(days));
    }

    public static long daysSince(LocalDate lastVisit, LocalDate today) {
        return ChronoUnit.DAYS.between(lastVisit, today);
    }

    public static String defaultMessage(String customerName, String shopName, long daysAway) {
        String first = customerName == null || customerName.isBlank()
                ? "tudo bem"
                : customerName.trim().split("\\s+")[0];
        return "Olá, " + first + "! Aqui é da " + shopName + ". Faz " + daysAway
                + " dias desde a sua última visita. Quer garantir um horário? É só responder esta mensagem.";
    }

    /** Link wa.me já com o texto preenchido. O telefone deve estar normalizado (DDD + número). */
    public static String whatsappUrl(String normalizedPhone, String message) {
        String text = URLEncoder.encode(message, StandardCharsets.UTF_8).replace("+", "%20");
        return "https://wa.me/55" + normalizedPhone + "?text=" + text;
    }

    public record Frequency(int visits, LocalDate lastVisit, Double averageIntervalDays, LocalDate expectedNextVisit) {
    }

    /** Frequência a partir dos dias das visitas concluídas (em qualquer ordem). */
    public static Frequency frequency(List<LocalDate> visitDays) {
        if (visitDays.isEmpty()) {
            return new Frequency(0, null, null, null);
        }
        List<LocalDate> days = new ArrayList<>(visitDays);
        Collections.sort(days);
        LocalDate last = days.get(days.size() - 1);
        if (days.size() < 2) {
            return new Frequency(1, last, null, null);
        }
        long total = ChronoUnit.DAYS.between(days.get(0), last);
        double average = (double) total / (days.size() - 1);
        return new Frequency(days.size(), last, Math.round(average * 10) / 10.0, last.plusDays(Math.round(average)));
    }
}
