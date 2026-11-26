"use client";
import { useState, useRef } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Download,
  Plus,
  ChevronDown,
} from "lucide-react";
import type { Row, Snapshot } from "@/lib/types";
import {
  financialDay,
  financialMetrics,
  movements,
  FINANCIAL_TIMEZONE,
  type Movement,
} from "@/lib/financial-ledger";

import { localDate } from "@/lib/time";
import { amount } from "./forms";
import { Empty, Field, csvDownload } from "./shared";
import { PrivacyButton, PrivateValue, usePrivateMoney } from "./privacy";
type Open = (type: string, value?: Row) => void;
export type { Movement } from "@/lib/financial-ledger";
export function Ledger({
  data,
  open,
  today = financialDay(new Date(), data.settings.timezone),
  history = false,
}: {
  data: Snapshot;
  open: Open;
  today?: string;
  history?: boolean;
}) {
  const zone = data.settings.timezone || FINANCIAL_TIMEZONE;
  const [period, setPeriod] = useState("month"),
    [from, setFrom] = useState(today.slice(0, 7) + "-01"),
    [to, setTo] = useState(today),
    [limit, setLimit] = useState(10);
  const start =
      !history || period === "today"
        ? today
        : period === "month"
          ? today.slice(0, 7) + "-01"
          : from,
    end = history && period === "custom" ? to : today;
  const m = financialMetrics(data, start, end),
    all = movements(data).filter((v) => v.day >= start && v.day <= end);
  return (
    <div className="pocket-ledger">
      <header className="ledger-period">
        {!history && (
          <time dateTime={today}>
            {localDate(today, 720, zone).toLocaleDateString("pt-BR", {
              timeZone: zone,
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </time>
        )}
        {history && (
          <div className="compact-views" aria-label="Período financeiro">
            {[
              ["today", "Hoje"],
              ["month", "Este mês"],
              ["custom", "Outro período"],
            ].map(([key, label]) => (
              <button
                key={key}
                className={period === key ? "selected" : ""}
                aria-pressed={period === key}
                onClick={() => {
                  setPeriod(key);
                  setLimit(10);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <PrivacyButton />
      </header>
      {history && period === "custom" && (
        <div className="ledger-date-range">
          <Field label="De">
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setLimit(15);
              }}
            />
          </Field>
          <Field label="Até">
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setLimit(15);
              }}
            />
          </Field>
        </div>
      )}
      {history && start > end && (
        <p className="error" role="alert">
          Escolha um período com início anterior ao fim.
        </p>
      )}
      <section className="ledger-summary" aria-label="Resumo financeiro">
        <div className="ledger-received">
          <span>{history ? "Recebido" : "Recebido hoje"}</span>
          <strong>
            <PrivateValue value={m.net} />
          </strong>
          <small>Recebimentos menos estornos</small>
        </div>
        <div>
          <span>{history ? "Despesas" : "Despesas de hoje"}</span>
          <strong>
            <PrivateValue value={m.expenses} />
          </strong>
        </div>
        <div>
          <span>{history ? "Saldo operacional estimado" : "Saldo do dia"}</span>
          <strong>
            <PrivateValue value={m.result} />
          </strong>
          <small>Recebido líquido − despesas</small>
        </div>
      </section>
      <section className="movement-list">
        <header>
          <h2>
            {history ? "Movimentações do período" : "Movimentações de hoje"}
          </h2>
          <span>{all.length} registros</span>
        </header>
        {all.slice(0, limit).map((v) => (
          <button
            className={`movement-row ${v.kind}`}
            key={v.kind + v.id}
            data-movement-id={v.id}
            onClick={() => open("movement", v)}
          >
            <span className="movement-time">
              {v.kind === "expense" && !v.record.created_at
                ? "—"
                : new Date(
                    v.kind === "expense" ? v.record.created_at : v.date,
                  ).toLocaleTimeString("pt-BR", {
                    timeZone: zone,
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
            </span>
            <span className="movement-icon">
              {v.kind === "payment" ? (
                <ArrowDownLeft size={18} />
              ) : (
                <ArrowUpRight size={18} />
              )}
            </span>
            <span className="movement-person">
              <b>{v.title}</b>
              <small>
                {v.description} ·{" "}
                {new Date(v.date).toLocaleDateString("pt-BR", {
                  timeZone: FINANCIAL_TIMEZONE,
                  day: "2-digit",
                  month: "2-digit",
                })}
              </small>
            </span>
            <strong>
              <PrivateValue
                value={Math.abs(v.amount)}
                sign={v.kind === "payment" ? "+" : "−"}
              />
            </strong>
            <ChevronRight size={16} />
          </button>
        ))}
        {!all.length && (
          <Empty
            title={
              history
                ? "Nenhuma movimentação neste período."
                : "Nenhuma movimentação hoje."
            }
            text=""
          />
        )}
        {all.length > limit && (
          <button className="load-more" onClick={() => setLimit(limit + 10)}>
            Mostrar mais {Math.min(10, all.length - limit)} movimentações
          </button>
        )}
      </section>
      <details className="pocket-disclosure ledger-more">
        <summary>
          Outras ações <ChevronDown size={16} />
        </summary>
        <button
          className="btn"
          onClick={() => open("expense", { date: today })}
        >
          <Plus size={16} />
          Registrar despesa
        </button>
        <button
          className="btn"
          onClick={() =>
            csvDownload("movimentacoes.csv", [
              ["Tipo", "Data", "Descrição", "Valor"],
              ...all.map((v) => [
                v.kind === "payment"
                  ? "Recebimento"
                  : v.kind === "refund"
                    ? "Estorno"
                    : "Despesa",
                v.date,
                v.title,
                (v.amount / 100).toFixed(2),
              ]),
            ])
          }
        >
          <Download size={16} />
          Exportar movimentações
        </button>
        <p className="footnote">
          O arquivo exportado contém os valores completos.
        </p>
        {history && data.settings.monthlyGoal > 0 && (
          <p>
            Meta do mês:{" "}
            <PrivateValue
              value={
                financialMetrics(data, today.slice(0, 7) + "-01", today).net
              }
            />{" "}
            de <PrivateValue value={data.settings.monthlyGoal} />
          </p>
        )}
      </details>
      <p className="footnote">
        Saldo estimado pelos registros. Não é saldo bancário nem lucro contábil.
      </p>
    </div>
  );
}
export function MovementDetail({
  movement: v,
  data,
  open,
}: {
  movement: Movement;
  data: Snapshot;
  open: Open;
}) {
  const payment =
    v.kind === "payment" ? data.payments.find((p) => p.id === v.id) : null;
  const a = payment
    ? data.appointments.find((a) => a.id === payment.appointment_id)
    : null;
  const record = payment || v.record;
  const methods: Record<string, string> = {
    pix: "Pix",
    cash: "Dinheiro",
    debit: "Cartão de débito",
    credit: "Cartão de crédito",
    other: "Outro",
  };
  return (
    <div className="quick-form movement-detail">
      <div className="detail-amount">
        <span>
          {v.kind === "payment"
            ? "Recebimento"
            : v.kind === "refund"
              ? "Devolução registrada"
              : "Despesa"}
        </span>
        <PrivacyButton />
        <strong>
          <PrivateValue
            value={Math.abs(v.amount)}
            sign={v.kind === "payment" ? "+" : "−"}
          />
        </strong>
      </div>
      <h2>{v.title}</h2>
      <p>{v.description}</p>
      <dl className="compact-facts">
        <div>
          <dt>Data</dt>
          <dd>
            {new Date(v.date).toLocaleString("pt-BR", {
              timeZone: data.settings.timezone,
            })}
          </dd>
        </div>
        {record.recorded_by && (
          <div>
            <dt>Registrado por</dt>
            <dd>{record.recorded_by}</dd>
          </div>
        )}
        {record.method && (
          <div>
            <dt>Forma</dt>
            <dd>{methods[record.method] || record.method}</dd>
          </div>
        )}
        {record.reason && (
          <div>
            <dt>Motivo</dt>
            <dd>{record.reason}</dd>
          </div>
        )}
        {record.notes && (
          <div>
            <dt>Observações</dt>
            <dd>{record.notes}</dd>
          </div>
        )}
        {payment && (
          <div>
            <dt>Devolvido</dt>
            <dd>
              <PrivateValue value={payment.refunded} />
            </dd>
          </div>
        )}
      </dl>
      {v.kind === "refund" && (
        <button
          className="btn wide"
          onClick={() => {
            const original = movements(data).find(
              (item) =>
                item.kind === "payment" && item.id === v.record.payment_id,
            );
            if (original) open("movement", original);
          }}
        >
          Ver pagamento original <ChevronRight size={16} />
        </button>
      )}
      {a && (
        <button className="btn wide" onClick={() => open("detail", a)}>
          Ver atendimento <ChevronRight size={16} />
        </button>
      )}
      {payment &&
        data.refunds
          .filter((r) => r.payment_id === payment.id)
          .map((r) => (
            <p className="refund-history" key={r.id}>
              Devolução de <PrivateValue value={r.amount} /> · {r.reason}
            </p>
          ))}
      {payment && payment.refunded < payment.amount && (
        <details className="pocket-disclosure">
          <summary>
            Outras ações <ChevronDown size={16} />
          </summary>
          <button className="btn" onClick={() => open("refund", payment)}>
            Registrar devolução
          </button>
          <p className="footnote">
            Registro interno de uma devolução. Nenhuma transferência bancária é
            feita pelo sistema.
          </p>
        </details>
      )}
    </div>
  );
}
export function RefundFlow({
  payment: p,
  save,
  zone = FINANCIAL_TIMEZONE,
}: {
  payment: Row;
  zone?: string;
  save: (name: string, payload: Row) => Promise<void>;
}) {
  const money = usePrivateMoney(),
    [value, setValue] = useState(((p.amount - p.refunded) / 100).toFixed(2)),
    [reason, setReason] = useState(""),
    [review, setReview] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID()),
    processing = useRef(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (processing.current) return;
    setError("");
    try {
      const cents = amount(value);
      if (cents <= 0 || cents > p.amount - p.refunded)
        throw new Error("Informe um valor dentro do disponível.");
      if (reason.trim().length < 3)
        throw new Error("Informe o motivo da devolução.");
      if (!review) {
        setReview(true);
        return;
      }
      processing.current = true;
      setBusy(true);
      await save("refund", {
        id: p.id,
        amount: cents,
        reason: reason.trim(),
        key: key.current,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      processing.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="quick-form refund-flow" onSubmit={submit}>
      <div className="refund-heading">
        <h2>{review ? "Confirmar devolução" : "Registrar devolução"}</h2>
        <PrivacyButton />
      </div>
      <div className="original-payment">
        <p>{p.customer_name}</p>
        <span>Pagamento original: {money(p.amount)}</span>
        <small>
          {new Date(p.received_at).toLocaleString("pt-BR", { timeZone: zone })}{" "}
          · {p.method?.toUpperCase()}
        </small>
        <b>Disponível para devolução: {money(p.amount - p.refunded)}</b>
      </div>
      {review ? (
        <div className="refund-review">
          <span>Valor a registrar</span>
          <strong>{money(amount(value))}</strong>
          <p>{reason}</p>
          <p>
            Confirme que a devolução foi feita ao cliente por outro meio. Este
            registro apenas ajusta o financeiro interno.
          </p>
        </div>
      ) : (
        <>
          <Field label="Valor a devolver (R$)">
            <input
              required
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </Field>
          <Field label="Motivo da devolução">
            <textarea
              required
              minLength={3}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <p className="footnote">Não há devolução bancária automática.</p>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="refund-actions">
        {review && (
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={() => setReview(false)}
          >
            Voltar
          </button>
        )}
        <button className="btn primary" disabled={busy}>
          {busy
            ? "Registrando…"
            : review
              ? "Confirmar registro da devolução"
              : "Revisar devolução"}
        </button>
      </div>
    </form>
  );
}
