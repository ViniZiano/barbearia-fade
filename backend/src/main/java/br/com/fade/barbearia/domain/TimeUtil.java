package br.com.fade.barbearia.domain;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeParseException;

/**
 * Datas e horários sempre calculados no fuso configurado da barbearia
 * (nunca no fuso do servidor ou do navegador).
 */
public final class TimeUtil {
    private TimeUtil() {
    }

    public static ZoneId zone(String id) {
        try {
            return ZoneId.of(id);
        } catch (DateTimeException e) {
            throw new DomainException("Fuso horário inválido.");
        }
    }

    public static LocalDate dayKey(Instant at, ZoneId zone) {
        return at.atZone(zone).toLocalDate();
    }

    /** Instante correspondente a "dia + minutos desde 00:00" no fuso (1440 = 00:00 do dia seguinte). */
    public static Instant localInstant(LocalDate day, int minutes, ZoneId zone) {
        return ZonedDateTime.of(day.atStartOfDay().plusMinutes(minutes), zone).toInstant();
    }

    public static Instant startOfDay(LocalDate day, ZoneId zone) {
        return localInstant(day, 0, zone);
    }

    public static int minuteOfDay(Instant at, ZoneId zone) {
        ZonedDateTime z = at.atZone(zone);
        return z.getHour() * 60 + z.getMinute();
    }

    public static LocalDate parseDate(String raw) {
        try {
            if (raw == null || !raw.matches("\\d{4}-\\d{2}-\\d{2}")) {
                throw new DomainException("Data inválida.");
            }
            return LocalDate.parse(raw);
        } catch (DateTimeParseException e) {
            throw new DomainException("Data inválida.");
        }
    }

    public static Instant parseInstant(String raw) {
        try {
            return java.time.OffsetDateTime.parse(raw).toInstant();
        } catch (DateTimeParseException | NullPointerException e) {
            throw new DomainException("Data e hora inválidas. Use o formato ISO 8601 com fuso.");
        }
    }
}
