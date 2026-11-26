"use client";
import { PaymentOptions, ActionButton } from "./product-ui";
import { usePrivateMoney, PrivacyButton } from "./privacy";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Search } from "lucide-react";
import type { Appointment, Row, Snapshot } from "@/lib/types";

import { clock, localDate } from "@/lib/time";
import { api, Empty, Field, initials } from "./shared";
import { amount } from "./forms";
type Save = (action: string, payload: Row) => Promise<unknown>;
export function QuickBooking({
  data,
  context = {},
  onSuccess,
  onBusyChange,
}: {
  data: Snapshot;
  context?: Row;
  onSuccess: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const money = usePrivateMoney();
  const customer = context.customer;
  const [serviceIds, setServiceIds] = useState<string[]>(
      context.serviceIds ||
        ([
          data.services.find((s) => s.active && s.category === "Corte")?.id ||
            data.services.find((s) => s.active)?.id,
        ].filter(Boolean) as string[]),
    ),
    [professionalId, setProfessionalId] = useState(
      context.professionalId || "ph",
    ),
    [date, setDate] = useState(context.date || data.today),
    [slots, setSlots] = useState<string[]>([]),
    [start, setStart] = useState(context.start || ""),
    [name, setName] = useState(customer?.name || ""),
    [phone, setPhone] = useState(customer?.phone || ""),
    [email, setEmail] = useState(customer?.email || ""),
    [search, setSearch] = useState(""),
    [showCustomers, setShowCustomers] = useState(!customer),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false),
    [showMore, setShowMore] = useState(false);
  const key = useRef(crypto.randomUUID());
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    setSlots([]);
    api(
      `slots?date=${date}&services=${serviceIds.join(",")}&professional=${professionalId}`,
    )
      .then((r) => {
        if (alive) {
          setSlots(r.slots);
          setStart((old: string) => (r.slots.includes(old) ? old : ""));
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [date, serviceIds, professionalId]);
  const selected = data.services.filter((s) => serviceIds.includes(s.id)),
    total = selected.reduce((n, s) => n + s.price, 0),
    duration = selected.reduce((n, s) => n + s.duration, 0);
  return (
    <form
      className="quick-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        onBusyChange?.(true);
        setError("");
        const f = new FormData(e.currentTarget);
        try {
          await api("book", {
            name,
            phone,
            email,
            serviceIds,
            professionalId,
            start,
            key: key.current,
            source: String(f.get("source") || "manual"),
            communication: customer?.communication || false,
          });
          onSuccess();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          onBusyChange?.(false);
          setBusy(false);
        }
      }}
    >
      <div className="quick-client-heading">
        <span className="eyebrow">QUEM VEM PARA A CADEIRA?</span>
        {name && (
          <button
            type="button"
            className="text-link"
            onClick={() => setShowCustomers(!showCustomers)}
          >
            {showCustomers ? "Fechar busca" : "Trocar cliente"}
          </button>
        )}
      </div>
      {showCustomers && (
        <>
          <div className="search">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente cadastrado"
              aria-label="Buscar cliente cadastrado"
              autoComplete="off"
            />
          </div>
          {search && (
            <div className="quick-client-results">
              {data.customers
                .filter((c) =>
                  `${c.name} ${c.phone}`
                    .toLowerCase()
                    .includes(search.toLowerCase()),
                )
                .slice(0, 5)
                .map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => {
                      setName(c.name);
                      setPhone(c.phone);
                      setEmail(c.email || "");
                      setShowCustomers(false);
                      setSearch("");
                    }}
                  >
                    <span className="avatar">{initials(c.name)}</span>
                    <span>
                      <b>{c.name}</b>
                      <small>{c.phone}</small>
                    </span>
                    <ArrowRight size={16} />
                  </button>
                ))}
            </div>
          )}
        </>
      )}
      <div className="form-grid">
        <Field label="Nome do cliente">
          <input
            required
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
          />
        </Field>
        <Field label="WhatsApp com DDD">
          <input
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
          />
        </Field>
      </div>
      <div className="form-grid">
        <Field label="Serviço">
          <select
            value={serviceIds[0] || ""}
            required
            onChange={(e) => setServiceIds([e.target.value])}
          >
            <option value="" disabled>
              Selecione
            </option>
            {data.services
              .filter((s) => s.active)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {money(s.price)}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Data">
          <input
            type="date"
            required
            min={data.today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
      </div>
      {(data.professionals?.filter((p) => p.active).length || 0) > 1 && (
        <Field label="Profissional">
          <select
            value={professionalId}
            onChange={(e) => setProfessionalId(e.target.value)}
          >
            {data.professionals
              ?.filter((p) => p.active)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </Field>
      )}
      <div className="slots-heading">
        <h3>Escolha o horário</h3>
        <span>
          {duration} min · {data.settings.professional}
        </span>
      </div>
      <div className="slot-list quick-slots" aria-busy={loading}>
        {loading ? (
          <p role="status">Consultando a agenda…</p>
        ) : (
          slots.map((s) => (
            <button
              type="button"
              key={s}
              className={`slot ${start === s ? "selected" : ""}`}
              aria-pressed={start === s}
              onClick={() => setStart(s)}
            >
              {clock(s, data.settings.timezone)}
            </button>
          ))
        )}
      </div>
      {!loading && !slots.length && (
        <Empty
          title="Sem horários nesta data."
          text="Escolha outro dia ou revise o serviço."
        />
      )}
      <details
        open={showMore}
        onToggle={(e) => setShowMore(e.currentTarget.open)}
        className="progressive"
      >
        <summary>
          Mais opções <span>E-mail, origem e serviços adicionais</span>
        </summary>
        <Field label="E-mail (opcional)">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Origem">
          <select name="source" defaultValue="manual">
            <option value="manual">Reserva manual</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="phone">Telefone</option>
            <option value="walkin">Presencial</option>
          </select>
        </Field>
        <div className="extra-services">
          {data.services
            .filter((s) => s.active && s.id !== serviceIds[0])
            .map((s) => (
              <label className="checkbox" key={s.id}>
                <input
                  type="checkbox"
                  checked={serviceIds.includes(s.id)}
                  onChange={(e) =>
                    setServiceIds((ids) =>
                      e.target.checked
                        ? [...ids, s.id]
                        : ids.filter((id) => id !== s.id),
                    )
                  }
                />
                {s.name} · {money(s.price)}
              </label>
            ))}
        </div>
      </details>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="quick-submit">
        <div>
          <b>{money(total)}</b>
          <small>
            {start
              ? `${date.split("-").reverse().join("/")} · ${clock(start, data.settings.timezone)}`
              : "Selecione um horário"}
            {data.settings.requireConfirmation
              ? " · Pendente"
              : " · Confirmado"}
          </small>
        </div>
        <button
          className="btn primary"
          disabled={busy || loading || !start || !serviceIds.length}
        >
          {busy ? "Salvando…" : "Salvar encaixe"}
          <Check size={16} />
        </button>
      </div>
    </form>
  );
}
export function QuickBlock({
  data,
  context = {},
  save,
}: {
  data: Snapshot;
  context?: Row;
  save: Save;
}) {
  const [date, setDate] = useState(context.date || data.today),
    [professionalId, setProfessionalId] = useState(
      context.professionalId || "ph",
    ),
    [time, setTime] = useState(
      context.start ? clock(context.start, data.settings.timezone) : "12:00",
    ),
    [duration, setDuration] = useState(context.duration || 30),
    [advanced, setAdvanced] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <form
      className="quick-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const f = new FormData(e.currentTarget);
        try {
          const [h, m] = time.split(":").map(Number),
            start = localDate(date, h * 60 + m, data.settings.timezone),
            end = advanced
              ? localDate(
                  String(f.get("endDate")),
                  String(f.get("endTime"))
                    .split(":")
                    .map(Number)
                    .reduce((n, v, i) => n + v * (i === 0 ? 60 : 1), 0),
                  data.settings.timezone,
                )
              : new Date(start.getTime() + duration * 60000);
          await save("block", {
            professionalId,
            start: start.toISOString(),
            end: end.toISOString(),
            reason: String(f.get("reason") || "Pausa"),
          });
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="context-intro">Escolha o intervalo para bloquear.</p>
      {(data.professionals?.filter((p) => p.active).length || 0) > 1 && (
        <Field label="Profissional do bloqueio">
          <select
            value={professionalId}
            onChange={(e) => setProfessionalId(e.target.value)}
          >
            {data.professionals
              ?.filter((p) => p.active)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </Field>
      )}
      <div className="form-grid">
        <Field label="Data do bloqueio">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </Field>
        <Field label="Início">
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            required
          />
        </Field>
      </div>
      <span className="field-label">Quanto tempo?</span>
      <div className="choice-row">
        {[30, 60, 120].map((n) => (
          <button
            type="button"
            className={duration === n && !advanced ? "selected" : ""}
            key={n}
            onClick={() => {
              setDuration(n);
              setAdvanced(false);
            }}
          >
            {n < 60 ? "30 min" : `${n / 60} hora${n > 60 ? "s" : ""}`}
          </button>
        ))}
        <button
          type="button"
          className={advanced ? "selected" : ""}
          onClick={() => setAdvanced(!advanced)}
        >
          Outro período
        </button>
      </div>
      {!advanced && (
        <p className="block-duration-note">
          Intervalo selecionado: {duration} min
        </p>
      )}
      {advanced && (
        <div className="form-grid">
          <Field label="Data final">
            <input type="date" name="endDate" defaultValue={date} required />
          </Field>
          <Field label="Horário final">
            <input type="time" name="endTime" defaultValue="18:00" required />
          </Field>
        </div>
      )}
      <Field label="Motivo">
        <input
          name="reason"
          defaultValue="Pausa"
          required
          minLength={2}
          maxLength={200}
        />
      </Field>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="btn primary wide" disabled={busy}>
        {busy ? "Bloqueando…" : "Bloquear horário"}
        <Check size={16} />
      </button>
    </form>
  );
}
export function QuickPayment({
  a,
  save,
  later,
  completed = false,
  onDiscount,
}: {
  a: Appointment;
  save: Save;
  later: () => void;
  completed?: boolean;
  onDiscount?: () => void;
}) {
  const money = usePrivateMoney();
  const [method, setMethod] = useState("pix"),
    [value, setValue] = useState(
      ((a.total - a.discount - a.paid) / 100).toFixed(2),
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [split, setSplit] = useState(false),
    [secondMethod, setSecondMethod] = useState("cash"),
    [firstAmount, setFirstAmount] = useState(
      ((a.total - a.discount - a.paid) / 200).toFixed(2),
    );
  const paymentLock = useRef(false);
  const key = useRef(crypto.randomUUID()),
    balance = Math.max(0, a.total - a.discount - a.paid);
  return (
    <form
      className="quick-form payment-flow"
      onSubmit={async (e) => {
        e.preventDefault();
        if (paymentLock.current) return;
        paymentLock.current = true;
        setBusy(true);
        setError("");
        try {
          if (split) {
            const total = amount(value),
              first = amount(firstAmount);
            if (first <= 0 || first >= total)
              throw new Error(
                "Divida o valor em duas partes maiores que zero.",
              );
            await save("payment.split", {
              id: a.id,
              key: key.current,
              parts: [
                { amount: first, method },
                { amount: total - first, method: secondMethod },
              ],
            });
          } else
            await save("payment", {
              id: a.id,
              amount: amount(value),
              method,
              key: key.current,
            });
        } catch (e) {
          setError((e as Error).message);
        } finally {
          paymentLock.current = false;
          setBusy(false);
        }
      }}
    >
      {completed && (
        <p className="completion-note">
          <Check size={16} />
          Atendimento concluído e salvo.
        </p>
      )}
      <div className="payment-person">
        <span className="avatar">{initials(a.customer_name)}</span>
        <div>
          <b>{a.customer_name}</b>
          <small>{a.services.map((s) => s.name).join(" + ")}</small>
        </div>
      </div>
      <div className="amount-due">
        <span>Pagamentos pendentes</span>
        <PrivacyButton />
        <strong>{money(balance)}</strong>
        {a.paid > 0 && <small>Já recebido: {money(a.paid)}</small>}
      </div>
      {balance > 0 ? (
        <>
          <h3 className="payment-question">Como o cliente pagou?</h3>
          <PaymentOptions value={method} onChange={setMethod} />
          <details
            className="progressive"
            onToggle={(event) => setSplit(event.currentTarget.open)}
          >
            <summary>Dividir entre duas formas</summary>
            <div className="split-payment">
              <Field label="Primeira parte (R$)">
                <input
                  value={firstAmount}
                  inputMode="decimal"
                  onChange={(e) => setFirstAmount(e.target.value)}
                />
              </Field>
              <p>A primeira parte usa a forma selecionada acima.</p>
              <fieldset>
                <legend>Segunda forma de pagamento</legend>
                <PaymentOptions
                  value={secondMethod}
                  onChange={setSecondMethod}
                />
              </fieldset>
              <p>O restante será registrado na segunda forma.</p>
            </div>
          </details>
          <details className="progressive">
            <summary>Outras formas</summary>
            <button
              className="btn"
              type="button"
              aria-pressed={method === "other"}
              onClick={() => setMethod("other")}
            >
              Outro
            </button>
          </details>
          <details className="progressive">
            <summary>
              Pagamento parcial <span>Alterar o valor recebido</span>
            </summary>
            <Field label="Valor recebido (R$)">
              <input
                inputMode="decimal"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                required
              />
            </Field>
          </details>
          {onDiscount && (
            <details className="progressive">
              <summary>Ajustar o atendimento</summary>
              <ActionButton onClick={onDiscount}>Aplicar desconto</ActionButton>
            </details>
          )}
          <p className="footnote">
            Confira o recebimento antes de salvar. Registro manual.
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="payment-footer">
            <button className="text-link" type="button" onClick={later}>
              Ainda não pagou
            </button>
            <button className="btn primary" disabled={busy}>
              {busy ? "Registrando…" : "Confirmar recebimento"}
              <Check size={16} />
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="success">Este atendimento já está pago.</p>
          <button type="button" className="btn primary wide" onClick={later}>
            Voltar à operação
          </button>
        </>
      )}
    </form>
  );
}
