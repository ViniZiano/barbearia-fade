"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  Download,
  Scissors,
  ShieldCheck,
} from "lucide-react";
import { api, Brand, Connection, Empty, Field, Loading } from "./shared";
import { calendarFile } from "./booking";
import { labels, money, type Row } from "@/lib/types";
import { dayKey, clock } from "@/lib/time";
export function ManageBooking({ token: initialToken }: { token?: string }) {
  const [token, setToken] = useState(initialToken || ""),
    [entry, setEntry] = useState(""),
    [data, setData] = useState<Row | null>(null),
    [info, setInfo] = useState<Row | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [edit, setEdit] = useState(false),
    [date, setDate] = useState(dayKey()),
    [slots, setSlots] = useState<string[]>([]),
    [start, setStart] = useState(""),
    [success, setSuccess] = useState(""),
    [tab, setTab] = useState("Reserva");
  const load = () =>
    api(`reservation?token=${encodeURIComponent(token)}`)
      .then(setData)
      .catch((e) => setError(e.message));
  useEffect(() => {
    api("public")
      .then(setInfo)
      .catch(() => {});
    if (token) load();
  }, [token]);
  useEffect(() => {
    if (!edit || !data) return;
    const ids = data.appointment.services.map((s: Row) => s.service_id);
    api(`slots?date=${date}&services=${ids.join(",")}`)
      .then((r) => {
        setSlots(r.slots);
        setStart("");
      })
      .catch((e) => setError(e.message));
  }, [edit, date, data]);
  async function act(action: string, p: Row = {}) {
    setBusy(true);
    setError("");
    try {
      await api("reservation", { token, action, ...p });
      setSuccess("Alteração salva.");
      setEdit(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="public-page">
      <Connection />
      <header className="public-header">
        <a href="/agendar">
          <Brand publicBrand />
        </a>
        <a className="text-link" href="/agendar">
          Novo agendamento <ArrowRight size={15} />
        </a>
      </header>
      <main className="manage-content">
        <span className="eyebrow">SEU ESPAÇO</span>
        <h1>Seu próximo cuidado.</h1>
        <p className="muted">Acompanhe sua reserva e mantenha tudo em dia.</p>
        {!token ? (
          <form
            className="panel token-form"
            onSubmit={(e) => {
              e.preventDefault();
              setError("");
              const value =
                entry.trim().split("/reserva/").at(-1)?.split(/[?#]/)[0] || "";
              setToken(value);
            }}
          >
            <ShieldCheck size={28} />
            <h2>Entre com seu link de reserva.</h2>
            <p>
              O link foi exibido na confirmação do seu agendamento. Ele protege
              seus dados e dispensa senha.
            </p>
            <Field label="Link ou código de gerenciamento">
              <input
                value={entry}
                onChange={(e) => setEntry(e.target.value)}
                required
                placeholder="Cole seu link pessoal aqui"
              />
            </Field>
            <button className="btn primary">
              Acessar minha reserva <ArrowRight size={16} />
            </button>
          </form>
        ) : !data ? (
          error ? (
            <p className="error">{error}</p>
          ) : (
            <Loading />
          )
        ) : (
          <>
            <div className="filter-tabs">
              {["Reserva", "Histórico", "Perfil"].map((t) => (
                <button
                  key={t}
                  className={t === tab ? "active" : ""}
                  onClick={() => setTab(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            {success && <p className="success">{success}</p>}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {tab === "Reserva" ? (
              <div className="panel manage-reservation">
                <div className="manage-reservation-header">
                  <span className="avatar dark">
                    <Scissors size={23} />
                  </span>
                  <div>
                    <h2>
                      {data.appointment.services
                        .map((s: Row) => s.name)
                        .join(" + ")}
                    </h2>
                    <p>
                      Com{" "}
                      {data.appointment.professional_name ||
                        info?.settings.professional ||
                        "PH"}
                    </p>
                  </div>
                  <span className={`badge ${data.appointment.status}`}>
                    {labels[data.appointment.status]}
                  </span>
                </div>
                <dl>
                  <div>
                    <dt>Data</dt>
                    <dd>
                      {new Date(data.appointment.start_at).toLocaleDateString(
                        "pt-BR",
                        { weekday: "long", day: "numeric", month: "long" },
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Horário</dt>
                    <dd>
                      {clock(data.appointment.start_at)}–
                      {clock(data.appointment.end_at)}
                    </dd>
                  </div>
                  <div>
                    <dt>Valor contratado</dt>
                    <dd>
                      {money(
                        data.appointment.total - data.appointment.discount,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Saldo a pagar</dt>
                    <dd>
                      {money(
                        Math.max(
                          0,
                          data.appointment.total -
                            data.appointment.discount -
                            data.appointment.paid,
                        ),
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Referência</dt>
                    <dd>#{data.appointment.id.slice(0, 8).toUpperCase()}</dd>
                  </div>
                </dl>
                {["pending", "confirmed"].includes(data.appointment.status) && (
                  <div className="detail-actions">
                    {data.appointment.status === "pending" && (
                      <button
                        className="btn primary"
                        disabled={busy}
                        onClick={() => act("confirm")}
                      >
                        <Check size={16} />
                        Confirmar presença
                      </button>
                    )}
                    {info?.deposit?.enabled &&
                      info.deposit.percent > 0 &&
                      !data.appointment.deposit_paid &&
                      data.appointment.paid <
                        data.appointment.total - data.appointment.discount && (
                        <button
                          className="btn primary"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setError("");
                            try {
                              const r = await api("deposit", { token });
                              location.assign(r.url);
                            } catch (e) {
                              setError((e as Error).message);
                              setBusy(false);
                            }
                          }}
                        >
                          Pagar sinal de {info.deposit.percent}%
                        </button>
                      )}
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => setEdit(!edit)}
                    >
                      <CalendarDays size={16} />
                      Remarcar
                    </button>
                    <button
                      className="btn"
                      onClick={() => calendarFile(data.appointment)}
                    >
                      <Download size={16} />
                      Calendário
                    </button>
                    <button
                      className="text-link danger"
                      disabled={busy}
                      onClick={() => {
                        if (
                          confirm(
                            "Cancelar esta reserva? O horário será liberado.",
                          )
                        )
                          act("cancel");
                      }}
                    >
                      Cancelar reserva
                    </button>
                  </div>
                )}
                {edit && (
                  <div className="reschedule-form">
                    <Field label="Nova data">
                      <input
                        type="date"
                        min={dayKey()}
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                      />
                    </Field>
                    <div className="slot-list">
                      {slots.map((s) => (
                        <button
                          className={`slot ${start === s ? "selected" : ""}`}
                          key={s}
                          onClick={() => setStart(s)}
                        >
                          {clock(s)}
                        </button>
                      ))}
                    </div>
                    {!slots.length && (
                      <p className="muted">
                        Sem horários disponíveis nesta data.
                      </p>
                    )}
                    <button
                      className="btn primary"
                      disabled={busy || !start}
                      onClick={() => act("reschedule", { start })}
                    >
                      Confirmar novo horário
                    </button>
                  </div>
                )}
                <p className="footnote">
                  Remarcações e cancelamentos exigem{" "}
                  {info?.settings.cancellationHours || 0} horas de antecedência.
                  Após esse prazo, entre em contato com a barbearia.
                </p>
              </div>
            ) : tab === "Histórico" ? (
              <section className="panel">
                {data.history.map((a: Row) => (
                  <div className="history-item" key={a.id}>
                    <span>
                      <b>{new Date(a.start_at).toLocaleDateString("pt-BR")}</b>
                      <small>
                        {a.services.map((s: Row) => s.name).join(" + ")}
                      </small>
                    </span>
                    <span className={`badge ${a.status}`}>
                      {labels[a.status]}
                    </span>
                    <b>{money(a.paid)}</b>
                  </div>
                ))}
              </section>
            ) : (
              <form
                className="panel profile-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  act("profile", {
                    name: f.get("name"),
                    phone: f.get("phone"),
                    email: f.get("email"),
                    communication: f.has("communication"),
                  });
                }}
              >
                <Field label="Nome">
                  <input
                    name="name"
                    defaultValue={data.customer.name}
                    required
                    minLength={2}
                  />
                </Field>
                <Field label="WhatsApp">
                  <input
                    name="phone"
                    type="tel"
                    defaultValue={data.customer.phone}
                    required
                  />
                </Field>
                <Field label="E-mail (opcional)">
                  <input
                    name="email"
                    type="email"
                    defaultValue={data.customer.email || ""}
                  />
                </Field>
                <label className="checkbox">
                  <input
                    name="communication"
                    type="checkbox"
                    defaultChecked={data.customer.communication}
                  />
                  Autorizo contato sobre novidades e horários.
                </label>
                <button className="btn primary" disabled={busy}>
                  <Check size={16} />
                  Salvar contato
                </button>
              </form>
            )}
          </>
        )}
        <footer className="booking-page-footer">
          <a href="/privacidade">Privacidade e seus dados</a>
          <small>Seu link é pessoal. Evite compartilhá-lo.</small>
        </footer>
      </main>
    </div>
  );
}
