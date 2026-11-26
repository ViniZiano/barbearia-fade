"use client";
import { CalendarDays, ChevronLeft, ChevronRight, Check } from "lucide-react";
import { addDay } from "@/lib/time";
import { calendarMonth, shiftMonth } from "@/lib/public-booking-model";
import type { DayAvailability } from "./use-booking-availability";
import styles from "./public-booking.module.css";
export function BookingCalendar({
  today,
  last,
  date,
  weekStart,
  setWeekStart,
  month,
  setMonth,
  calendar,
  setCalendar,
  onDate,
  availability,
}: {
  today: string;
  last: string;
  date: string;
  weekStart: string;
  setWeekStart: (v: string) => void;
  month: string;
  setMonth: (v: string) => void;
  calendar: boolean;
  setCalendar: (v: boolean) => void;
  onDate: (v: string) => void;
  availability: Record<string, DayAvailability>;
}) {
  const { days, offset } = calendarMonth(month);
  const weekEnd = addDay(weekStart, 6);
  const monthLabel = (value: string, short = false) =>
    new Date(value + "T12:00:00").toLocaleDateString(
      "pt-BR",
      short ? { month: "short" } : { month: "long", year: "numeric" },
    );
  function choose(d: string) {
    if (d >= today && d <= last) {
      onDate(d);
      setCalendar(false);
    }
  }
  function tile(d: string, mini = false) {
    const entry = availability[d],
      outside = d < today || d > last,
      unavailable = !!entry && !entry.error && !entry.slots.length,
      checking = !entry || !!entry.error,
      selected = d === date;
    return (
      <button
        type="button"
        key={d}
        className={`${mini ? styles.monthDay : styles.day} ${selected ? styles.daySelected : ""}`}
        aria-pressed={selected}
        data-today={d === today}
        disabled={outside || unavailable || checking}
        aria-label={`${mini ? "" : new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "") + " "}${Number(d.slice(8))} ${!mini ? (d === today ? "Hoje" : unavailable ? "Sem vagas" : checking ? "…" : "") : ""}, ${new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}${selected ? ", selecionado" : ""}${d === today ? ", hoje" : ""}${outside ? ", fora do período de agendamento" : unavailable ? ", sem horários" : entry?.error ? ", falha ao consultar" : checking ? ", consultando disponibilidade" : ""}`}
        onClick={() => choose(d)}
      >
        {!mini && (
          <span>
            {new Date(d + "T12:00:00")
              .toLocaleDateString("pt-BR", { weekday: "short" })
              .replace(".", "")}
          </span>
        )}{" "}
        <b>{Number(d.slice(8))}</b>{" "}
        {!mini && (
          <small>
            {d === today ? (
              "Hoje"
            ) : unavailable ? (
              "Sem vagas"
            ) : checking ? (
              "…"
            ) : selected ? (
              <Check size={12} />
            ) : (
              ""
            )}
          </small>
        )}
      </button>
    );
  }
  return (
    <div className={styles.datePicker}>
      <div className={styles.dateNavigation}>
        <span>
          {weekStart.slice(0, 7) === weekEnd.slice(0, 7)
            ? monthLabel(weekStart)
            : `${monthLabel(weekStart, true)} / ${monthLabel(weekEnd, true)} ${weekEnd.slice(0, 4)}`}
        </span>
        <div>
          <button
            type="button"
            aria-label="Semana anterior"
            disabled={weekStart <= today}
            onClick={() =>
              setWeekStart(
                addDay(weekStart, -7) < today ? today : addDay(weekStart, -7),
              )
            }
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            aria-label="Próxima semana"
            disabled={addDay(weekStart, 7) > last}
            onClick={() => setWeekStart(addDay(weekStart, 7))}
          >
            <ChevronRight size={18} />
          </button>
          <button
            type="button"
            className={styles.openCalendar}
            aria-label="Escolher outra data"
            aria-expanded={calendar}
            onClick={() => {
              setMonth(date.slice(0, 7));
              setCalendar(!calendar);
            }}
          >
            <CalendarDays size={17} />
            <span>Escolher outra data</span>
          </button>
        </div>
      </div>
      <div className={styles.days} aria-label="Dias disponíveis">
        {Array.from({ length: 7 }, (_, i) => addDay(weekStart, i)).map((d) =>
          tile(d),
        )}
      </div>
      {calendar && (
        <section className={styles.calendar} aria-label="Calendário mensal">
          <header>
            <button
              type="button"
              aria-label="Mês anterior"
              disabled={month <= today.slice(0, 7)}
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft size={18} />
            </button>
            <h2>
              {new Date(month + "-01T12:00:00").toLocaleDateString("pt-BR", {
                month: "long",
                year: "numeric",
              })}
            </h2>
            <button
              type="button"
              aria-label="Próximo mês"
              disabled={month >= last.slice(0, 7)}
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight size={18} />
            </button>
          </header>
          <div className={styles.monthGrid}>
            {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => (
              <span key={d}>{d}</span>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <span key={"blank" + i} />
            ))}
            {days.map((d) => tile(d, true))}
          </div>
          <label className={styles.dateShortcut}>
            Ir direto à data
            <input
              type="date"
              aria-label="Data do atendimento"
              min={today}
              max={last}
              value={date}
              onChange={(e) => {
                if (e.target.value >= today && e.target.value <= last)
                  choose(e.target.value);
              }}
            />
          </label>
        </section>
      )}
    </div>
  );
}
