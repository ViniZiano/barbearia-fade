"use client";
import { useEffect, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  LockKeyhole,
  ChevronDown,
  ChevronRight as Arrow,
  Link2,
} from "lucide-react";
import type { Appointment, Snapshot, Row } from "@/lib/types";
import { labels } from "@/lib/types";
import { dayKey, clock, addDay } from "@/lib/time";
import { dailyAppointments, freeIntervals } from "@/lib/operational-model";
import { ActionButton, StatusBadge } from "./product-ui";
import { Empty } from "./shared";
type Open = (type: string, value?: Row) => void;
export function CompactAppointment({
  a,
  data,
  open,
  action,
  busy,
  next = false,
}: {
  a: Appointment;
  data: Snapshot;
  open: Open;
  action?: (name: string, payload: Row) => Promise<boolean>;
  busy?: boolean;
  next?: boolean;
}) {
  const duration = Math.round(
      (new Date(a.end_at).getTime() - new Date(a.start_at).getTime()) / 60000,
    ),
    current = a.status === "confirmed" && a.attendance === "in_progress";
  return (
    <div
      className={`compact-booking ${current ? "in-chair" : ""} ${next ? "is-next" : ""} ${a.status}`}
    >
      <button className="booking-open" onClick={() => open("detail", a)}>
        <span className="booking-hour">
          {clock(a.start_at, data.settings.timezone)}
          <small>{duration} min</small>
        </span>
        <span className="booking-person">
          <b>
            {a.customer_name}
            {next && <small className="next-marker">Próximo</small>}
          </b>
          <small>
            {a.services.map((s) => s.name).join(" + ")}
            {data.professionals && data.professionals.length > 1
              ? ` · ${a.professional_name || "PH"}`
              : ""}
            {a.recurrence_id ? " · Recorrente" : ""}
          </small>
          <StatusBadge status={a.status} attendance={a.attendance} />
        </span>
        <Arrow size={17} />
      </button>
      {current && action && (
        <ActionButton
          primary
          className="row-finish"
          disabled={busy}
          onClick={() =>
            action("appointment.complete", { id: a.id }).catch(() => {})
          }
        >
          Finalizar atendimento
        </ActionButton>
      )}
    </div>
  );
}
export function Agenda({
  data: allData,
  open,
  action,
  busy,
}: {
  data: Snapshot;
  open: Open;
  action: (name: string, payload: Row) => Promise<boolean>;
  busy: boolean;
}) {
  const [date, setDate] = useState(allData.today),
    [view, setView] = useState("Dia"),
    [calendar, setCalendar] = useState(false);
  const [professional, setProfessional] = useState("ph");
  const customHours = allData.weeklyHours?.find(
    (h) =>
      h.professional_id === professional &&
      h.weekday === new Date(date + "T12:00:00Z").getUTCDay(),
  );
  const data: Snapshot = {
    ...allData,
    appointments: allData.appointments.filter(
      (a) => (a.professional_id || "ph") === professional,
    ),
    blocks: allData.blocks.filter(
      (b) => (b.professional_id || "ph") === professional,
    ),
    settings: {
      ...allData.settings,
      ...(customHours
        ? {
            opening: customHours.opening,
            closing: customHours.closing,
            breakStart: customHours.break_start,
            breakEnd: customHours.break_end,
            closedDays: customHours.closed
              ? [new Date(date + "T12:00:00Z").getUTCDay()]
              : [],
          }
        : {}),
    },
  };
  const zone = data.settings.timezone,
    gaps = freeIntervals(data, date);
  const forDay = (d: string) =>
    data.appointments
      .filter((a) => dayKey(a.start_at, zone) === d)
      .sort((a, b) => a.start_at.localeCompare(b.start_at));
  const rows = forDay(date),
    active = rows.filter((a) => !["cancelled", "no_show"].includes(a.status));
  const nextId = rows.find(
    (a) =>
      ["pending", "confirmed"].includes(a.status) &&
      a.attendance === "not_started" &&
      new Date(a.start_at) >= new Date(),
  )?.id;
  const week = Array.from({ length: 7 }, (_, i) => addDay(date, i - 3));
  const blocked = data.blocks.filter(
    (b) => dayKey(b.start_at, zone) <= date && dayKey(b.end_at, zone) >= date,
  );
  const monthStart = date.slice(0, 8) + "01",
    offset = (new Date(monthStart + "T12:00:00Z").getUTCDay() + 6) % 7,
    monthDays = new Date(
      Number(date.slice(0, 4)),
      Number(date.slice(5, 7)),
      0,
    ).getDate();
  function step(n: number) {
    if (view === "Mês") {
      const d = new Date(date + "T12:00:00Z");
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + n);
      setDate(d.toISOString().slice(0, 10));
    } else setDate(addDay(date, n * (view === "Semana" ? 7 : 1)));
  }
  return (
    <div className="pocket-agenda">
      <header className="pocket-heading">
        <div>
          <h1>Agenda</h1>
          <span>
            {active.length} atendimento{active.length === 1 ? "" : "s"} no dia
          </span>
        </div>
        <button
          className="icon-btn"
          aria-label="Abrir calendário"
          aria-expanded={calendar}
          onClick={() => setCalendar(!calendar)}
        >
          <CalendarDays size={21} />
        </button>
      </header>
      {(allData.professionals?.filter((p) => p.active).length || 0) > 1 && (
        <div className="booking-professional">
          <label htmlFor="agenda-professional">Agenda de</label>
          <select
            id="agenda-professional"
            value={professional}
            onChange={(e) => setProfessional(e.target.value)}
          >
            {allData.professionals
              ?.filter((p) => p.active || p.id === professional)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </div>
      )}
      <div className="agenda-day-controls">
        <button
          className="icon-btn"
          aria-label="Dia anterior"
          onClick={() => step(-1)}
        >
          <ChevronLeft size={18} />
        </button>
        <button className="text-link" onClick={() => setDate(data.today)}>
          Hoje
        </button>
        <input
          type="date"
          aria-label="Data da agenda"
          value={date}
          onChange={(e) => {
            if (e.target.value) setDate(e.target.value);
          }}
        />
        <button
          className="icon-btn"
          aria-label="Próximo dia"
          onClick={() => step(1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      {calendar && (
        <div className="inline-calendar">
          <div>
            <strong>Ir para uma data</strong>
            <button
              className="text-link"
              onClick={() => {
                setView("Mês");
                setCalendar(false);
              }}
            >
              Ver mês
            </button>
          </div>
          <input
            type="date"
            aria-label="Escolher data no calendário"
            value={date}
            onChange={(e) => {
              if (e.target.value) {
                setDate(e.target.value);
                setCalendar(false);
                setView("Dia");
              }
            }}
          />
        </div>
      )}
      <nav className="day-rail" aria-label="Dias da agenda">
        {week.map((d) => (
          <button
            key={d}
            onClick={() => {
              setDate(d);
              setView("Dia");
            }}
            className={d === date ? "selected" : ""}
            aria-current={d === date ? "date" : undefined}
            title={new Date(d + "T12:00:00").toLocaleDateString("pt-BR", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          >
            <small>
              {new Date(d + "T12:00:00")
                .toLocaleDateString("pt-BR", { weekday: "short" })
                .replace(".", "")}
            </small>
            <b>{Number(d.slice(8))}</b>
            <span className={d === data.today ? "today-dot" : ""}>
              {forDay(d).filter(
                (a) => !["cancelled", "no_show"].includes(a.status),
              ).length || "–"}
            </span>
          </button>
        ))}
      </nav>
      <div className="agenda-utilities">
        <div className="compact-views" aria-label="Visualização da agenda">
          {["Dia", "Semana", "Mês", "Lista"].map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              className={view === v ? "selected" : ""}
              onClick={() => setView(v)}
            >
              {v}
            </button>
          ))}
        </div>
        <button
          className="text-link"
          onClick={() =>
            open("booking", { date, professionalId: professional })
          }
        >
          <Plus size={16} />
          Adicionar encaixe
        </button>
      </div>
      {view === "Mês" ? (
        <section className="pocket-month" aria-label="Calendário mensal">
          <h2>
            {new Date(monthStart + "T12:00:00").toLocaleDateString("pt-BR", {
              month: "long",
              year: "numeric",
            })}
          </h2>
          <div className="month-days">
            {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => (
              <small key={d}>{d}</small>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <span key={"empty" + i} />
            ))}
            {Array.from({ length: monthDays }, (_, i) => {
              const d = date.slice(0, 8) + String(i + 1).padStart(2, "0"),
                count = forDay(d).length;
              return (
                <button
                  key={d}
                  className={d === data.today ? "today" : ""}
                  onClick={() => {
                    setDate(d);
                    setView("Dia");
                  }}
                  title={`${i + 1}, ${count} atendimentos`}
                >
                  <b>{i + 1}</b>
                  <small>{count || "–"}</small>
                </button>
              );
            })}
          </div>
        </section>
      ) : view === "Semana" ? (
        <div className="pocket-week">
          {Array.from({ length: 7 }, (_, i) => addDay(date, i)).map((d) => (
            <section className="compact-day" key={d}>
              <h2>
                {new Date(d + "T12:00:00").toLocaleDateString("pt-BR", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                })}
              </h2>
              {forDay(d).map((a) => (
                <CompactAppointment
                  key={a.id}
                  a={a}
                  data={data}
                  open={(type, value) =>
                    open(
                      type,
                      ["booking", "block"].includes(type)
                        ? { ...value, professionalId: professional }
                        : value,
                    )
                  }
                  action={action}
                  busy={busy}
                  next={a.id === nextId}
                />
              ))}
              {!forDay(d).length && <p className="muted">Sem atendimentos.</p>}
            </section>
          ))}
        </div>
      ) : (
        <div className="pocket-day-layout">
          <section className="compact-day" aria-label="Atendimentos do dia">
            <h2>
              {new Date(date + "T12:00:00").toLocaleDateString("pt-BR", {
                weekday: "long",
                day: "numeric",
                month: "short",
              })}
            </h2>
            {rows.map((a) => (
              <CompactAppointment
                key={a.id}
                a={a}
                data={data}
                open={(type, value) =>
                  open(
                    type,
                    ["booking", "block"].includes(type)
                      ? { ...value, professionalId: professional }
                      : value,
                  )
                }
                action={action}
                busy={busy}
                next={a.id === nextId}
              />
            ))}
            {!rows.length && (
              <Empty
                title={
                  date === data.today
                    ? "Nenhum atendimento agendado para hoje."
                    : "Nenhum atendimento nesta data."
                }
                text=""
              />
            )}
          </section>
          <aside className="agenda-side-actions">
            <details className="pocket-disclosure">
              <summary>
                Horários livres <ChevronDown size={16} />
              </summary>
              {gaps.map((gap) => (
                <div className="free-interval" key={gap.start}>
                  <span>
                    <b>
                      {clock(gap.start, zone)} – {clock(gap.end, zone)}
                    </b>
                    <small>Livre · {gap.minutes} min</small>
                  </span>
                  <button
                    className="icon-btn"
                    aria-label={`Bloquear intervalo de ${clock(gap.start, zone)} a ${clock(gap.end, zone)}`}
                    onClick={() =>
                      open("block", {
                        date,
                        start: gap.start,
                        duration: gap.minutes,
                        professionalId: professional,
                      })
                    }
                  >
                    <LockKeyhole size={17} />
                  </button>
                </div>
              ))}
              {!gaps.length && <p className="muted">Nenhum intervalo livre.</p>}
            </details>
            <details className="pocket-disclosure">
              <summary>
                Bloqueios {blocked.length > 0 && `· ${blocked.length}`}
                <ChevronDown size={16} />
              </summary>
              {blocked.map((b) => (
                <button
                  className="block-list-item"
                  key={b.id}
                  onClick={() => open("block-detail", b)}
                >
                  {b.reason}
                  <span>
                    {clock(b.start_at, zone)}–{clock(b.end_at, zone)}
                  </span>
                </button>
              ))}
              <button
                className="text-link"
                onClick={() =>
                  open("block", { date, professionalId: professional })
                }
              >
                <LockKeyhole size={16} />
                Bloquear horário
              </button>
            </details>
            <button
              className="text-link share-reservations"
              onClick={() => open("link")}
            >
              <Link2 size={16} />
              Compartilhar link de reservas
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
