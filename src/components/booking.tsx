"use client";
import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "./brand-mark";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  CalendarDays,
  Clock,
  Copy,
  Plus,
  ChevronRight,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import type { Row, Service } from "@/lib/types";
import { money } from "@/lib/types";
import { customerSchema, bookingSchema } from "@/lib/schemas";
import { clock, dayKey, addDay, localDate } from "@/lib/time";
import {
  formatBookingPhone,
  slotPeriods,
  weekContaining,
  calendarMonth,
} from "@/lib/public-booking-model";
import { api, Connection, download } from "./shared";
import { useFinancialDay } from "./use-financial-day";
import { BookingCalendar } from "./booking-calendar";
import { useBookingAvailability } from "./use-booking-availability";
import styles from "./public-booking.module.css";
import { BookingIdentity } from "./booking-identity";
import {
  readBookingDraft,
  saveBookingDraft,
  clearBookingDraft,
} from "@/lib/booking-draft";
type Contact = {
  name: string;
  phone: string;
  email: string;
  communication: boolean;
  source: string;
};
const steps = [
  "Escolha seu serviço",
  "Escolha seu horário",
  "Quase pronto!",
  "Confira seu agendamento",
];
export function Booking({
  embedded = false,
  onSuccess,
}: {
  embedded?: boolean;
  onSuccess?: () => void;
}) {
  const [info, setInfo] = useState<Row | null>(null),
    [loadError, setLoadError] = useState(""),
    [loading, setLoading] = useState(true),
    [step, setStep] = useState(0),
    [selected, setSelected] = useState<string[]>([]),
    [professionalId, setProfessionalId] = useState("ph"),
    [date, setDate] = useState(""),
    [weekStart, setWeekStart] = useState(""),
    [month, setMonth] = useState(""),
    [calendar, setCalendar] = useState(false),
    [start, setStart] = useState(""),
    [error, setError] = useState(""),
    [fieldErrors, setFieldErrors] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState<Row | null>(null),
    [refresh, setRefresh] = useState(0),
    [waiting, setWaiting] = useState(false),
    [waitSuccess, setWaitSuccess] = useState(false),
    [waitBusy, setWaitBusy] = useState(false);
  const [contact, setContact] = useState<Contact>({
    name: "",
    phone: "",
    email: "",
    communication: false,
    source: "manual",
  });
  const [clientAccount, setClientAccount] = useState<Row | null>(null);
  const [contactEditing, setContactEditing] = useState(false);
  const contactEdited = useRef(false);
  const fillAccount = (a: Row) => {
    setClientAccount(a);
    setContact((c) => ({
      ...c,
      name: a.name,
      phone: formatBookingPhone(a.phone),
      email: a.email || "",
      communication: a.communication || false,
    }));
  };
  const key = useRef(""),
    submitting = useRef(false),
    heading = useRef<HTMLHeadingElement>(null),
    retrying = useRef(false);
  const zone = info?.settings.timezone || "America/Recife",
    today = useFinancialDay(zone),
    last = addDay(today, info?.settings.horizon || 60);
  const services: Service[] = info?.services || [],
    chosen = services.filter((s) => selected.includes(s.id)),
    total = chosen.reduce((sum, s) => sum + s.price, 0),
    duration = chosen.reduce((sum, s) => sum + s.duration, 0);
  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const data = await api("public");
      setInfo(data);
      const preferred = new URLSearchParams(location.search);
      const repeatIds = (preferred.get("services") || "")
        .split(",")
        .filter(Boolean);
      if (repeatIds.length) {
        const valid = [...new Set(repeatIds)].filter((id) =>
          data.services.some((s: Service) => s.id === id),
        );
        if (valid.length) {
          setSelected(valid);
          setStep(1);
        }
        if (valid.length !== repeatIds.length)
          setError(
            "Alguns serviços não estão mais disponíveis. Revise a seleção.",
          );
      }
      const preferredProfessional = preferred.get("professional");
      if (data.professionals?.some((p: Row) => p.id === preferredProfessional))
        setProfessionalId(preferredProfessional!);
      const first = dayKey(new Date(), data.settings.timezone);
      setDate(first);
      setWeekStart(first);
      setMonth(first.slice(0, 7));
      const draft =
        !embedded && location.pathname === "/agendar"
          ? readBookingDraft()
          : null;
      if (draft) {
        const activeIds = draft.services.filter((id) =>
          data.services.some((s: Service) => s.id === id),
        );
        if (
          activeIds.length !== draft.services.length ||
          draft.date < first ||
          draft.date > addDay(first, data.settings.horizon || 60)
        ) {
          clearBookingDraft();
          setError(
            "Sua seleção expirou ou um serviço mudou. Escolha novamente.",
          );
        } else {
          setSelected(activeIds);
          const draftProfessional = draft.professionalId || "ph";
          setProfessionalId(draftProfessional);
          setDate(draft.date);
          setWeekStart(draft.date);
          setMonth(draft.date.slice(0, 7));
          key.current = draft.key;
          setStep(1);
          const fresh = await api(
            `slots?date=${draft.date}&services=${encodeURIComponent(activeIds.join(","))}&professional=${draftProfessional}`,
          );
          if (fresh.slots.includes(draft.start)) {
            setStart(draft.start);
            setStep(2);
          } else {
            setStart("");
            setError(
              "O horário selecionado ficou indisponível. Escolha outro para continuar.",
            );
          }
        }
      }
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    key.current = crypto.randomUUID();
    void load();
    if (!embedded)
      api("client/me")
        .then((r) => {
          if (r.account) {
            setClientAccount(r.account);
            if (!contactEdited.current) fillAccount(r.account);
          }
        })
        .catch(() => {});
    if (!embedded && location.pathname.endsWith("/confirmacao")) {
      let saved: Row | null = null;
      try {
        saved = JSON.parse(sessionStorage.getItem("ph-confirmation") || "null");
      } catch {}
      if (saved?.token) {
        api(`reservation?token=${encodeURIComponent(saved.token)}`)
          .then((data) => {
            const a = data.appointment;
            if (!["pending", "confirmed"].includes(a.status)) return;
            setResult({
              id: a.id,
              token: saved!.token,
              status: a.status,
              start: a.start_at,
              total: a.total - a.discount,
              duration: Math.round(
                (new Date(a.end_at).getTime() -
                  new Date(a.start_at).getTime()) /
                  60000,
              ),
              services: a.services.map((s: Service) => s.name),
            });
            setStep(4);
          })
          .catch(() => {});
      }
    }
  }, [embedded]);
  useEffect(() => {
    if (!info) return;
    if (!date || date < today) {
      setDate(today);
      setWeekStart(today);
      setStart("");
    }
    if (!weekStart || weekStart < today) setWeekStart(today);
  }, [today, info, date, weekStart]);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (step < 4) window.scrollTo({ top: 0, behavior: "auto" });
  }, [step]);
  const dates =
    step === 1 && weekStart
      ? [
          ...Array.from({ length: 7 }, (_, i) => addDay(weekStart, i)),
          date,
          ...(calendar ? calendarMonth(month).days : []),
        ].filter((d) => d >= today && d <= last)
      : [];
  const availability = useBookingAvailability(
      selected,
      dates,
      step === 1,
      refresh,
      professionalId,
    ),
    entry = availability[date],
    slots = entry?.slots || [],
    slotsBusy = step === 1 && !entry,
    slotsError = entry?.error || "";
  useEffect(() => {
    if (entry && !entry.error && start && !entry.slots.includes(start))
      setStart("");
  }, [entry, start]);
  useEffect(() => {
    if (step !== 1) return;
    const sync = () => {
      if (document.visibilityState === "visible") setRefresh((v) => v + 1);
    };
    const timer = setInterval(sync, 60000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [step]);
  function chooseDate(value: string) {
    if (value < today || value > last) return;
    if (value !== date) setStart("");
    setDate(value);
    if (value < weekStart || value > addDay(weekStart, 6))
      setWeekStart(weekContaining(value, today));
    setError("");
    setWaitSuccess(false);
    setWaiting(false);
  }
  function changeService(id: string) {
    const next = selected.includes(id)
      ? selected.filter((v) => v !== id)
      : [...selected, id];
    const parsed = bookingSchema.shape.serviceIds.safeParse(next);
    if (next.length && !parsed.success) {
      setError("Escolha até oito serviços por agendamento.");
      return;
    }
    setSelected(next);
    setStart("");
    setError("");
  }
  function go(value: number) {
    if (submitting.current) return;
    setError("");
    setStep(value);
  }
  function validateContact() {
    const parsed = customerSchema.safeParse(contact);
    if (parsed.success) {
      setFieldErrors({});
      return parsed.data;
    }
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0]);
      if (!errors[field])
        errors[field] =
          field === "name"
            ? "Informe seu nome com pelo menos duas letras."
            : issue.message;
    }
    setFieldErrors(errors);
    const first = Object.keys(errors)[0];
    document.getElementById("client-" + first)?.focus();
    return null;
  }
  async function confirm() {
    if (submitting.current) return;
    if (!chosen.length || !start) {
      setError("Escolha os serviços e um horário antes de confirmar.");
      return;
    }
    const valid = validateContact();
    if (!valid) {
      setStep(2);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const saved = await api("book", {
        ...valid,
        serviceIds: selected,
        professionalId,
        start,
        source: embedded ? contact.source : "public",
        key: key.current,
        expectClient: !!clientAccount,
      });
      setResult(saved);
      if (!embedded) clearBookingDraft();
      setStep(4);
      try {
        sessionStorage.setItem("ph-confirmation", JSON.stringify(saved));
      } catch {}
      if (onSuccess) onSuccess();
      else window.history.replaceState(null, "", "/agendar/confirmacao");
    } catch (e) {
      const message = (e as Error).message;
      if (/horário|disponível|conflito|período/i.test(message)) {
        setStart("");
        setStep(1);
        setRefresh((v) => v + 1);
        setError(
          "Esse horário acabou de ficar indisponível. Escolha outro para continuar.",
        );
      } else if (
        /sessão terminou|Entre novamente/i.test(message) &&
        clientAccount
      ) {
        setClientAccount(null);
        setStep(2);
        setError(
          "Entre novamente para salvar na sua conta ou continue como visitante.",
        );
      } else setError(message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const mainLabel =
    step === 0
      ? "Escolher horário"
      : step === 1
        ? "Continuar"
        : step === 2
          ? "Revisar agendamento"
          : busy
            ? "Confirmando…"
            : "Confirmar horário";
  const mainAction = () => {
    if (step === 0 && chosen.length) go(1);
    else if (step === 1 && start) go(2);
    else if (step === 2) {
      if (validateContact()) go(3);
    } else if (step === 3) void confirm();
  };
  const summary = (
    <>
      <div className={styles.summaryServices}>
        {chosen.map((s) => (
          <div key={s.id}>
            <span>{s.name}</span>
            <b>{money(s.price)}</b>
          </div>
        ))}
      </div>
      <dl className={styles.summaryFacts}>
        <div>
          <dt>Duração</dt>
          <dd>{duration} min</dd>
        </div>
        {start && (
          <div>
            <dt>Horário</dt>
            <dd>
              {new Date(start).toLocaleDateString("pt-BR", {
                timeZone: zone,
                day: "numeric",
                month: "short",
              })}{" "}
              · {clock(start, zone)}
            </dd>
          </div>
        )}
        <div className={styles.summaryTotal}>
          <dt>Total</dt>
          <dd>{money(total)}</dd>
        </div>
      </dl>
    </>
  );
  return (
    <div
      className={`${styles.shell} ${chosen.length && step < 4 ? styles.withBar : ""}`}
      data-contact-editing={step === 2 && contactEditing}
    >
      <Connection />
      {!embedded && (
        <header className={styles.header}>
          <a
            href="/agendar"
            className={`${styles.brand} fade-public-brand`}
            aria-label="Fade, agendamento"
          >
            <BrandLogo />
          </a>
          <a className={styles.reservationLink} href="/cliente">
            Minha reserva <ChevronRight size={15} />
          </a>
        </header>
      )}
      {loading ? (
        <main className={styles.loading} role="status">
          <p>Carregando serviços…</p>
          <div />
          <div />
          <div />
        </main>
      ) : loadError ? (
        <main className={styles.loading}>
          <h1>Não foi possível abrir a agenda.</h1>
          <p className={`${styles.problem} error`} role="alert">
            {loadError}
          </p>
          <button className={styles.secondary} onClick={() => void load()}>
            <RefreshCw size={17} />
            Tentar novamente
          </button>
        </main>
      ) : (
        info && (
          <main
            className={`${styles.layout} ${step === 4 ? styles.successLayout : ""}`}
          >
            <section className={styles.flow} aria-label="Agendamento">
              {step < 4 ? (
                <>
                  <div
                    className={styles.progress}
                    aria-label={`Passo ${step + 1} de 4`}
                  >
                    <span>Passo {step + 1} de 4</span>
                    <div
                      role="progressbar"
                      aria-label="Etapas do agendamento"
                      aria-valuemin={1}
                      aria-valuemax={4}
                      aria-valuenow={step + 1}
                    >
                      <i style={{ width: `${(step + 1) * 25}%` }} />
                    </div>
                  </div>
                  <div className={styles.stepHeading}>
                    {step > 0 && (
                      <button
                        className={styles.back}
                        onClick={() => go(step - 1)}
                        disabled={busy}
                      >
                        <ArrowLeft size={17} />
                        Voltar
                      </button>
                    )}
                    <h1 ref={heading} tabIndex={-1}>
                      {steps[step]}
                    </h1>
                    {step === 0 && <p>Selecione um ou mais serviços.</p>}
                    {step === 2 && (
                      <p>Precisamos apenas dos seus dados para confirmar.</p>
                    )}
                    {info.demo && (
                      <small className={styles.demo}>
                        Demonstração · dados fictícios
                      </small>
                    )}
                  </div>
                  {step === 2 && !embedded && (
                    <BookingIdentity
                      account={clientAccount}
                      onAccount={fillAccount}
                      onSignup={() => {
                        try {
                          saveBookingDraft({
                            services: selected,
                            professionalId,
                            date,
                            start,
                            key: key.current,
                          });
                          location.assign("/cliente/cadastro");
                        } catch {
                          setError(
                            "Não foi possível guardar a seleção neste navegador. Tente novamente.",
                          );
                        }
                      }}
                    />
                  )}
                  {step === 0 && (
                    <div className={styles.services}>
                      {services.map((s) => (
                        <button
                          type="button"
                          className={`${styles.service} ${selected.includes(s.id) ? styles.serviceSelected : ""}`}
                          aria-pressed={selected.includes(s.id)}
                          key={s.id}
                          onClick={() => changeService(s.id)}
                        >
                          <span className={styles.serviceBody}>
                            <b>{s.name}</b>
                            <small>{s.duration} min</small>
                            {selected.includes(s.id) && s.description && (
                              <span className={styles.description}>
                                {s.description}
                              </span>
                            )}
                          </span>
                          <strong>{money(s.price)}</strong>
                          <span className={styles.selection}>
                            {selected.includes(s.id) ? (
                              <Check size={17} />
                            ) : (
                              <Plus size={17} />
                            )}
                          </span>
                        </button>
                      ))}
                      {!services.length && (
                        <div className={styles.empty}>
                          <h2>Nenhum serviço disponível.</h2>
                          <p>A barbearia ainda está preparando a agenda.</p>
                        </div>
                      )}
                    </div>
                  )}
                  {step === 1 && (
                    <>
                      {(info.professionals?.length || 0) > 1 && (
                        <div className="booking-professional">
                          <label htmlFor="booking-professional">
                            Com quem você quer agendar?
                          </label>
                          <select
                            id="booking-professional"
                            value={professionalId}
                            onChange={(e) => {
                              setProfessionalId(e.target.value);
                              setStart("");
                            }}
                          >
                            {info.professionals.map((p: Row) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                                {p.specialty ? ` · ${p.specialty}` : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <BookingCalendar
                        today={today}
                        last={last}
                        date={date}
                        weekStart={weekStart}
                        setWeekStart={setWeekStart}
                        month={month}
                        setMonth={setMonth}
                        calendar={calendar}
                        setCalendar={setCalendar}
                        onDate={chooseDate}
                        availability={availability}
                      />
                      <div className={styles.timeHeading}>
                        <h2>Horários disponíveis</h2>
                        <span>{duration} min</span>
                      </div>
                      {slotsBusy ? (
                        <div className={styles.slotLoading} role="status">
                          <LoaderCircle size={18} className="spin" />
                          Consultando horários…
                        </div>
                      ) : slotsError ? (
                        <div className={styles.empty}>
                          <p role="alert" className={`${styles.problem} error`}>
                            {slotsError}
                          </p>
                          <button
                            className={styles.secondary}
                            onClick={() => setRefresh((v) => v + 1)}
                          >
                            Tentar novamente
                          </button>
                        </div>
                      ) : slots.length ? (
                        <div className={`${styles.slotGroups} public-slots`}>
                          {slotPeriods(slots, zone).map((group) => (
                            <section
                              key={group.name}
                              className={styles.timeGroup}
                              aria-label={`Horários da ${group.name.toLowerCase()}`}
                            >
                              <h3>{group.name}</h3>
                              <div>
                                {group.slots.map((value) => (
                                  <button
                                    type="button"
                                    key={value}
                                    className={`${styles.timeButton} slot ${start === value ? styles.timeSelected : ""}`}
                                    aria-pressed={start === value}
                                    onClick={() => {
                                      setStart(value);
                                      setError("");
                                    }}
                                  >
                                    {clock(value, zone)}
                                    {start === value && <Check size={13} />}
                                  </button>
                                ))}
                              </div>
                            </section>
                          ))}
                        </div>
                      ) : (
                        <div className={styles.empty}>
                          <h3>Sem horários neste dia.</h3>
                          <p>Escolha outra data para encontrar uma vaga.</p>
                          <button
                            className={styles.linkButton}
                            onClick={() => setWaiting(!waiting)}
                          >
                            Entrar na lista de espera
                          </button>
                        </div>
                      )}
                      {waiting && !slotsError && (
                        <form
                          className={styles.waitForm}
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (retrying.current) return;
                            retrying.current = true;
                            setWaitBusy(true);
                            setError("");
                            const form = new FormData(e.currentTarget);
                            try {
                              await api("waitlist", {
                                name: form.get("name"),
                                phone: form.get("phone"),
                                serviceId: selected[0],
                                date,
                                startMinute: 0,
                                endMinute: 1440,
                                consent: true,
                              });
                              setWaitSuccess(true);
                            } catch (e) {
                              setError((e as Error).message);
                            } finally {
                              retrying.current = false;
                              setWaitBusy(false);
                            }
                          }}
                        >
                          {waitSuccess ? (
                            <p role="status">
                              Interesse registrado. A barbearia poderá entrar em
                              contato se surgir uma vaga.
                            </p>
                          ) : (
                            <>
                              <h3>Avise-me se surgir uma vaga</h3>
                              <label className={styles.field}>
                                Seu nome
                                <input
                                  name="name"
                                  required
                                  minLength={2}
                                  autoComplete="name"
                                />
                              </label>
                              <label className={styles.field}>
                                WhatsApp com DDD
                                <input
                                  name="phone"
                                  type="tel"
                                  required
                                  autoComplete="tel"
                                />
                              </label>
                              <p>
                                Interesse em {chosen[0]?.name} no dia{" "}
                                {date.split("-").reverse().join("/")}, em
                                qualquer horário de atendimento.
                              </p>
                              <label className={styles.consent}>
                                <input type="checkbox" required />
                                Autorizo contato sobre esta vaga.
                              </label>
                              <button
                                className={styles.secondary}
                                disabled={waitBusy}
                              >
                                {waitBusy
                                  ? "Registrando…"
                                  : "Registrar interesse"}
                              </button>
                            </>
                          )}
                        </form>
                      )}
                    </>
                  )}
                  {step === 2 && (
                    <form
                      id="contact-form"
                      className={styles.contact}
                      onFocusCapture={() => setContactEditing(true)}
                      onChangeCapture={() => {
                        contactEdited.current = true;
                      }}
                      noValidate
                      onSubmit={(e) => {
                        e.preventDefault();
                        mainAction();
                      }}
                    >
                      <div className={styles.field}>
                        <label htmlFor="client-name">Nome completo</label>
                        <input
                          id="client-name"
                          required
                          name="name"
                          value={contact.name}
                          autoComplete="name"
                          maxLength={100}
                          placeholder="Nome e sobrenome"
                          aria-invalid={!!fieldErrors.name}
                          aria-describedby={
                            fieldErrors.name ? "error-name" : undefined
                          }
                          onChange={(e) => {
                            contactEdited.current = true;
                            setContact({ ...contact, name: e.target.value });
                            setFieldErrors({ ...fieldErrors, name: "" });
                          }}
                        />
                        {fieldErrors.name && (
                          <span className={styles.fieldError} id="error-name">
                            {fieldErrors.name}
                          </span>
                        )}
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="client-phone">WhatsApp com DDD</label>
                        <input
                          id="client-phone"
                          required
                          name="tel"
                          value={contact.phone}
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          placeholder="(81) 99999-9999"
                          aria-invalid={!!fieldErrors.phone}
                          aria-describedby={
                            fieldErrors.phone ? "error-phone" : "phone-hint"
                          }
                          onChange={(e) => {
                            setContact({
                              ...contact,
                              phone: formatBookingPhone(e.target.value),
                            });
                            setFieldErrors({ ...fieldErrors, phone: "" });
                          }}
                        />
                        {fieldErrors.phone ? (
                          <span className={styles.fieldError} id="error-phone">
                            {fieldErrors.phone}
                          </span>
                        ) : (
                          <small id="phone-hint">
                            Usado para contato sobre o seu horário.
                          </small>
                        )}
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="client-email">
                          E-mail{" "}
                          <span className={styles.optional}>(opcional)</span>
                        </label>
                        <input
                          id="client-email"
                          name="email"
                          value={contact.email}
                          type="email"
                          autoComplete="email"
                          placeholder="voce@email.com"
                          aria-invalid={!!fieldErrors.email}
                          aria-describedby={
                            fieldErrors.email ? "error-email" : undefined
                          }
                          onChange={(e) => {
                            setContact({ ...contact, email: e.target.value });
                            setFieldErrors({ ...fieldErrors, email: "" });
                          }}
                        />
                        {fieldErrors.email && (
                          <span className={styles.fieldError} id="error-email">
                            {fieldErrors.email}
                          </span>
                        )}
                      </div>
                      <button type="submit" hidden tabIndex={-1}>
                        Revisar agendamento
                      </button>
                      <label className={styles.consent}>
                        <input
                          type="checkbox"
                          checked={contact.communication}
                          onChange={(e) =>
                            setContact({
                              ...contact,
                              communication: e.target.checked,
                            })
                          }
                        />
                        Quero receber novidades e avisos de horários vagos.
                      </label>
                      <p className={styles.privacy}>
                        O contato sobre esta reserva não depende dessa
                        autorização.{" "}
                        <a href="/privacidade" target="_blank" rel="noreferrer">
                          Aviso de privacidade
                        </a>
                      </p>
                    </form>
                  )}
                  {step === 3 && (
                    <div className={styles.review}>
                      <div className={styles.reviewLead}>
                        <span>Seu horário</span>
                        <strong>{clock(start, zone)}</strong>
                        <p>
                          {new Date(start).toLocaleDateString("pt-BR", {
                            timeZone: zone,
                            weekday: "long",
                            day: "numeric",
                            month: "long",
                          })}
                        </p>
                      </div>
                      <dl>
                        <div>
                          <dt>Serviço{chosen.length > 1 ? "s" : ""}</dt>
                          <dd>{chosen.map((s) => s.name).join(" + ")}</dd>
                        </div>
                        <div>
                          <dt>Profissional</dt>
                          <dd>
                            {info.professionals?.find(
                              (p: Row) => p.id === professionalId,
                            )?.name || info.settings.professional}
                          </dd>
                        </div>
                        <div>
                          <dt>Duração</dt>
                          <dd>{duration} minutos</dd>
                        </div>
                        <div>
                          <dt>Cliente</dt>
                          <dd>
                            {contact.name}
                            <small>{contact.phone}</small>
                            {contact.email && <small>{contact.email}</small>}
                          </dd>
                        </div>
                        <div className={styles.reviewPrice}>
                          <dt>Valor total</dt>
                          <dd>{money(total)}</dd>
                        </div>
                      </dl>
                      <p className={styles.policy}>
                        Cancelamento ou remarcação até{" "}
                        {info.settings.cancellationHours} horas antes pelo link
                        da reserva.
                      </p>
                      <p className={styles.policy}>
                        {info.settings.requireConfirmation
                          ? `O pedido depende da confirmação de ${info.professionals?.find((p: Row) => p.id === professionalId)?.name || info.settings.professional}.`
                          : "A reserva será confirmada após salvar."}{" "}
                        Pagamento no atendimento.
                      </p>
                    </div>
                  )}
                  {error && (
                    <p className={`${styles.problem} error`} role="alert">
                      {error}
                    </p>
                  )}
                </>
              ) : (
                result && (
                  <BookingSuccess
                    result={result}
                    professional={
                      info.professionals?.find(
                        (p: Row) => p.id === professionalId,
                      )?.name || info.settings.professional
                    }
                    zone={zone}
                    account={clientAccount}
                  />
                )
              )}
            </section>
            {chosen.length > 0 && step < 4 && (
              <aside
                className={styles.sideSummary}
                aria-label="Resumo do agendamento"
              >
                <span className={styles.summaryKicker}>Sua reserva</span>
                <h2>
                  {info.professionals?.find((p: Row) => p.id === professionalId)
                    ?.name || info.settings.professional}
                </h2>
                {summary}
                <p>Pagamento no atendimento.</p>
                <button
                  type="button"

                  className={styles.primary}
                  disabled={
                    busy ||
                    (step === 1 && (!start || slotsBusy || !!slotsError))
                  }
                  onClick={(event) => {
                    event.preventDefault();
                    mainAction();
                  }}
                >
                  {mainLabel}
                  <ArrowRight size={17} />
                </button>
              </aside>
            )}
          </main>
        )
      )}
      {chosen.length > 0 && step < 4 && !loading && !loadError && (
        <div
          className={styles.bottomSummary}
          role="region"
          aria-label="Resumo da reserva"
        >
          <div>
            <span>
              {step === 0
                ? chosen.map((s) => s.name).join(" + ")
                : start
                  ? `${new Date(start).toLocaleDateString("pt-BR", { timeZone: zone, day: "numeric", month: "short" })} · ${clock(start, zone)}`
                  : chosen.map((s) => s.name).join(" + ")}
            </span>
            <b>
              {duration} min <i>·</i> {money(total)}
            </b>
          </div>
          <button
            type="button"

            className={styles.primary}
            disabled={
              busy || (step === 1 && (!start || slotsBusy || !!slotsError))
            }
            onClick={(event) => {
              event.preventDefault();
              mainAction();
            }}
          >
            {busy ? <LoaderCircle size={17} className="spin" /> : null}
            {mainLabel}
            {!busy && <ArrowRight size={16} />}
          </button>
        </div>
      )}
      {!loading && info && step < 4 && (
        <footer className={styles.footer}>
          {info.settings.address && <span>{info.settings.address}</span>}
          <span>Sem cobrança ao reservar.</span>
        </footer>
      )}
    </div>
  );
}
function BookingSuccess({
  result,
  professional,
  zone,
  account,
}: {
  result: Row;
  professional: string;
  zone: string;
  account: Row | null;
}) {
  const [copied, setCopied] = useState(false),
    [copyError, setCopyError] = useState(false);
  const successHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    successHeading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);
  const pending = result.status === "pending",
    url =
      typeof location !== "undefined"
        ? `${location.origin}/reserva/${result.token}`
        : "";
  return (
    <div className={styles.success}>
      <span className={styles.successMark}>
        <CheckCheck size={30} />
      </span>
      <span className={styles.successStatus}>
        {pending ? "Aguardando confirmação" : "Agendamento confirmado"}
      </span>
      <h1 ref={successHeading} tabIndex={-1}>
        {pending ? "Reserva recebida!" : "Horário reservado!"}
      </h1>
      <p>
        {pending
          ? `Aguardando confirmação de ${professional}. Acompanhe pelo seu link.`
          : "Seu agendamento foi confirmado."}
      </p>
      <div className={styles.ticket}>
        <strong>{clock(result.start, zone)}</strong>
        <span>
          {new Date(result.start).toLocaleDateString("pt-BR", {
            timeZone: zone,
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </span>
        <h2>{result.services.join(" + ")}</h2>
        <p>
          {professional} · {result.duration} min · {money(result.total)}
        </p>
        <small>Referência #{result.id.slice(0, 8).toUpperCase()}</small>
      </div>
      <div className={styles.successActions}>
        <a className={styles.primary} href={`/reserva/${result.token}`}>
          Ver minha reserva <ArrowRight size={17} />
        </a>
        <button
          className={styles.secondary}
          onClick={() => calendarFile(result)}
        >
          <CalendarDays size={17} />
          Adicionar ao calendário
        </button>
        <button
          className={styles.linkButton}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(
                `${result.services.join(" + ")} · ${new Date(result.start).toLocaleString("pt-BR", { timeZone: zone })} · ${url}`,
              );
              setCopied(true);
              setCopyError(false);
            } catch {
              setCopyError(true);
            }
          }}
        >
          <Copy size={16} />
          {copied ? "Informações copiadas" : "Copiar informações"}
        </button>
      </div>
      {copied && (
        <span role="status" className={styles.copyStatus}>
          Informações copiadas.
        </span>
      )}
      {copyError && (
        <div className={styles.problem} role="alert">
          Não foi possível copiar. Guarde este link:<a href={url}>{url}</a>
        </div>
      )}
      <a
        className={styles.secondary}
        href={account ? "/cliente" : "/cliente/cadastro"}
      >
        {account ? "Ver todos meus agendamentos" : "Salvar na Minha Conta"}
        <ArrowRight size={16} />
      </a>
      <p className={styles.privacy}>
        Seu link é pessoal. Guarde-o para acompanhar ou alterar a reserva.
      </p>
    </div>
  );
}
export function calendarFile(result: Row) {
  const format = (d: Date) =>
    d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const escape = (s: string) =>
    s
      .replaceAll("\\", "\\\\")
      .replaceAll("\n", "\\n")
      .replaceAll(",", "\\,")
      .replaceAll(";", "\\;")
      .replaceAll("\r", "");
  const start = new Date(result.start || result.start_at),
    duration =
      result.duration ||
      (result.services || []).reduce(
        (n: number, s: Row) => n + (s.duration || 0),
        0,
      ) ||
      30;
  const title =
    typeof result.services[0] === "string"
      ? result.services.join(" + ")
      : result.services.map((s: Row) => s.name).join(" + ");
  download(
    "fade-reserva.ics",
    new Blob(
      [
        `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Fade//PT-BR\r\nBEGIN:VEVENT\r\nUID:${result.id}@phbarber\r\nDTSTAMP:${format(new Date())}\r\nDTSTART:${format(start)}\r\nDTEND:${format(new Date(start.getTime() + duration * 60000))}\r\nSUMMARY:${escape("Fade · " + title)}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`,
      ],
      { type: "text/calendar;charset=utf-8" },
    ),
  );
}
