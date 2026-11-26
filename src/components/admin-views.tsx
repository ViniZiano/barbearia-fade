"use client";
import { usePrivateMoney } from "./privacy";
import Link from "next/link";
import { MonthlyReview } from "./product-reports";
import { Ledger } from "./ledger";
import { useEffect, useState } from "react";
import {
  Users,
  Scissors,
  Calendar,
  Wallet,
  Settings,
  Plus,
  ExternalLink,
  MoreHorizontal,
  Download,
  Receipt,
  Gift,
} from "lucide-react";
import type { Appointment, Row, Snapshot } from "@/lib/types";
import { labels } from "@/lib/types";
import { clock, dayKey, addDay } from "@/lib/time";
import { metrics, revenueSeries } from "@/lib/metrics";
import { api, Empty, Field, initials, csvDownload } from "./shared";
export function PageHeading({
  eyebrow,
  title,
  subtitle,
  action,
  level = 1,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  action?: React.ReactNode;
  level?: 1 | 2;
}) {
  return (
    <div className="page-heading">
      <div>
        {level === 1 ? (
          <h1>{title}</h1>
        ) : (
          <h2 className="section-heading-title">{title}</h2>
        )}
      </div>
      {action}
    </div>
  );
}
function Stat({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Wallet;
}) {
  return (
    <div className="stat">
      <div className="stat-label">
        {label}
        <Icon size={17} strokeWidth={1.5} />
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}
function AppointmentRow({
  a,
  onClick,
}: {
  a: Appointment;
  onClick: () => void;
}) {
  const money = usePrivateMoney();
  return (
    <button
      className={`appointment-row ${a.status === "cancelled" ? "is-cancelled" : ""}`}
      onClick={onClick}
    >
      <div className="appointment-time">
        <b>{clock(a.start_at)}</b>
        <small>{clock(a.end_at)}</small>
      </div>
      <div className="appointment-customer">
        <span className="avatar">{initials(a.customer_name)}</span>
        <div>
          <b>{a.customer_name}</b>
          <small>{a.services.map((s) => s.name).join(" + ")}</small>
        </div>
      </div>
      <span className={`badge ${a.status}`}>
        {a.attendance === "in_progress" ? "Em atendimento" : labels[a.status]}
      </span>
      <div className="appointment-price">
        <b>{money(a.total - a.discount)}</b>
        <small className={a.paid >= a.total - a.discount ? "paid" : ""}>
          {a.paid >= a.total - a.discount
            ? "Pago"
            : a.paid > 0
              ? "Pagamento parcial"
              : "A receber"}
        </small>
      </div>
      <MoreHorizontal size={18} />
    </button>
  );
}
function RevenueChart({
  series,
}: {
  series: { date: string; received: number }[];
}) {
  const money = usePrivateMoney();
  const max = Math.max(...series.map((s) => s.received), 100);
  return (
    <div
      className="revenue-chart"
      role="img"
      aria-label={
        "Recebimentos por dia: " +
        series.map((s) => s.date + ": " + money(s.received)).join("; ")
      }
    >
      <div className="chart-scale">
        <span>{money(max)}</span>
        <span>{money(Math.round(max / 2))}</span>
        <span>R$ 0</span>
      </div>
      <div className="chart-bars">
        {series.map((s) => (
          <div
            className="chart-col"
            key={s.date}
            title={`${s.date}: ${money(s.received)}`}
          >
            <div className="bar-space">
              <div
                className="bar"
                style={{
                  height: `${Math.max(s.received ? 2 : 0, (s.received / max) * 100)}%`,
                }}
              >
                <span>{money(s.received)}</span>
              </div>
            </div>
            <small>
              {new Date(`${s.date}T12:00:00`)
                .toLocaleDateString("pt-BR", { weekday: "short" })
                .replace(".", "")}
            </small>
          </div>
        ))}
      </div>
    </div>
  );
}
export { Agenda } from "./daily-agenda";
export { AppointmentDetail } from "./attendance";
export function Finance({
  data,
  section,
  open,
}: {
  data: Snapshot;
  section: string;
  open: (t: string, v?: Row) => void;
}) {
  const money = usePrivateMoney();
  const [from, setFrom] = useState(data.today.slice(0, 7) + "-01"),
    [to, setTo] = useState(data.today),
    [tab] = useState(section === "caixa" ? "Caixa" : "Despesas");
  const pays = data.payments.filter(
    (p) => dayKey(p.received_at) >= from && dayKey(p.received_at) <= to,
  );
  return (
    <>
      <PageHeading
        eyebrow="CLAREZA EM CADA NÚMERO"
        level={2}
        title={
          section === "caixa"
            ? "Caixa"
            : section === "despesas"
              ? "Despesas"
              : "Financeiro"
        }
        subtitle={
          section === "caixa"
            ? "Fechamentos e ajustes do caixa."
            : "Despesas do período selecionado."
        }
        action={
          <button
            className="btn primary"
            onClick={() => open(section === "caixa" ? "cash" : "expense")}
          >
            <Plus size={16} />{" "}
            {section === "caixa" ? "Fechar caixa" : "Registrar despesa"}
          </button>
        }
      />
      {section !== "caixa" && (
        <div className="period-filter">
          <Field label="De">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </Field>
          <Field label="Até">
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
          <button
            className="btn"
            onClick={() =>
              csvDownload("financeiro.csv", [
                ["Tipo", "Data", "Descrição", "Valor"],
                ...pays.map((p) => [
                  "Recebimento",
                  dayKey(p.received_at),
                  p.customer_name,
                  (p.amount / 100).toFixed(2),
                ]),
                ...data.expenses
                  .filter(
                    (e) =>
                      String(e.date).slice(0, 10) >= from &&
                      String(e.date).slice(0, 10) <= to,
                  )
                  .map((e) => [
                    "Despesa",
                    e.date,
                    e.description,
                    (e.amount / 100).toFixed(2),
                  ]),
              ])
            }
          >
            <Download size={16} />
            Exportar CSV
          </button>
        </div>
      )}
      <section className="panel">
        {tab === "Despesas" ? (
          <>
            <div className="panel-head">
              <h2>Despesas do período</h2>
              <button className="text-link" onClick={() => open("expense")}>
                Adicionar <Plus size={16} />
              </button>
            </div>
            {data.expenses
              .filter(
                (e) =>
                  String(e.date).slice(0, 10) >= from &&
                  String(e.date).slice(0, 10) <= to,
              )
              .map((e) => (
                <div className="transaction-row" key={e.id}>
                  <Receipt size={20} />
                  <div>
                    <b>{e.description}</b>
                    <small>
                      {String(e.date)
                        .slice(0, 10)
                        .split("-")
                        .reverse()
                        .join("/")}{" "}
                      · {e.category} · {e.method.toUpperCase()}
                    </small>
                  </div>
                  <b>{money(e.amount)}</b>
                </div>
              ))}
            {!data.expenses.length && (
              <Empty title="Nenhuma despesa registrada." />
            )}
          </>
        ) : (
          <>
            <div className="panel-head">
              <div>
                <h2>Fechamentos</h2>
                <p>Fechamentos preservados, com resumo e justificativa.</p>
              </div>
            </div>
            {data.cash.map((c) => (
              <div className="cash-history" key={c.id}>
                <h3>
                  {String(c.date).slice(0, 10).split("-").reverse().join("/")}
                </h3>
                <div>
                  <span>
                    Recebido<b>{money(c.summary.received)}</b>
                  </span>
                  <span>
                    Dinheiro esperado<b>{money(c.expected)}</b>
                  </span>
                  <span>
                    Dinheiro contado<b>{money(c.counted)}</b>
                  </span>
                  <span>
                    Diferença<b>{money(c.difference)}</b>
                  </span>
                </div>
                {c.notes && <p>{c.notes}</p>}
                {data.adjustments
                  .filter((a) => a.cash_session_id === c.id)
                  .map((a) => (
                    <p key={a.id}>
                      Ajuste: {money(a.amount)} · {a.reason} ·{" "}
                      {new Date(a.created_at).toLocaleString("pt-BR")}
                    </p>
                  ))}
                <button
                  className="text-link"
                  onClick={() => open("adjustment", c)}
                >
                  Registrar correção auditável <Plus size={14} />
                </button>
              </div>
            ))}
            {!data.cash.length && (
              <Empty
                title="Nenhum caixa fechado ainda."
                text="Ao encerrar o dia, registre o dinheiro contado e confira os totais."
              />
            )}
          </>
        )}
      </section>
      <p className="footnote">
        Resultado operacional estimado. Não equivale a lucro contábil. Registros
        manuais não representam conciliação bancária.
      </p>
    </>
  );
}
export function Reports({
  data,
  open,
  today,
}: {
  data: Snapshot;
  open: (type: string, value?: Row) => void;
  today: string;
}) {
  const money = usePrivateMoney();
  const [from, setFrom] = useState(addDay(data.today, -6)),
    [to, setTo] = useState(data.today);
  const m = metrics(data, from, to),
    series = revenueSeries(data, from, to);
  const ranking = data.services
    .map((s) => ({
      name: s.name,
      count: m.completed.reduce(
        (n, a) =>
          n +
          a.services.filter((v) => (v as unknown as Row).service_id === s.id)
            .length,
        0,
      ),
    }))
    .sort((a, b) => b.count - a.count);
  return (
    <>
      <PageHeading
        eyebrow="DECISÕES COM MAIS CLAREZA"
        level={2}
        title="Relatórios"
        subtitle="Cada indicador vem dos registros da sua barbearia."
        action={
          <button className="btn" onClick={() => window.print()}>
            <Download size={16} />
            Imprimir / Salvar PDF
          </button>
        }
      />
      <div className="period-filter">
        <select
          aria-label="Período do relatório"
          onChange={(e) => {
            const v = e.target.value;
            if (v === "today") {
              setFrom(data.today);
              setTo(data.today);
            }
            if (v === "week") {
              setFrom(addDay(data.today, -6));
              setTo(data.today);
            }
            if (v === "month") {
              setFrom(data.today.slice(0, 7) + "-01");
              setTo(data.today);
            }
            if (v === "30") {
              setFrom(addDay(data.today, -29));
              setTo(data.today);
            }
          }}
        >
          <option value="week">Últimos 7 dias</option>
          <option value="today">Hoje</option>
          <option value="month">Mês atual</option>
          <option value="30">Últimos 30 dias</option>
        </select>
        <input
          type="date"
          aria-label="Início do relatório"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <span>até</span>
        <input
          type="date"
          aria-label="Fim do relatório"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <button
          className="btn"
          onClick={() =>
            csvDownload("relatorio.csv", [
              ["Data", "Recebido", "Concluídos"],
              ...series.map((s) => [
                s.date,
                (s.received / 100).toFixed(2),
                s.completed,
              ]),
            ])
          }
        >
          CSV <Download size={15} />
        </button>
      </div>
      <MonthlyReview data={data} from={from} to={to} />
      <details className="pocket-disclosure">
        <summary>Histórico de movimentações</summary>
        <Ledger data={data} open={open} today={today} history />
      </details>
      <div className="stats-grid">
        <Stat
          label="Recebido líquido"
          value={money(m.net)}
          detail="Recebimentos menos estornos"
          icon={Wallet}
        />
        <Stat
          label="Atendimentos concluídos"
          value={String(m.completed.length)}
          detail={`${m.cuts} serviços de corte`}
          icon={Scissors}
        />
        <Stat
          label="Cancelamentos"
          value={String(m.cancelled)}
          detail={`${m.noShows} faltas no período`}
          icon={Calendar}
        />
        <Stat
          label="Ticket médio"
          value={money(m.ticket)}
          detail="Por atendimento com recebimento"
          icon={Receipt}
        />
      </div>
      <div className="reports-grid">
        <div className="panel">
          <div className="panel-head">
            <h2>Recebimentos por dia</h2>
          </div>
          <div className="report-chart">
            <RevenueChart series={series} />
          </div>
        </div>
        <div className="panel">
          <div className="panel-head">
            <h2>Serviços mais realizados</h2>
          </div>
          {ranking.map((s, i) => (
            <div className="simple-rank" key={s.name}>
              <span>{i + 1}.</span>
              <b>{s.name}</b>
              <span>{s.count} serviços</span>
            </div>
          ))}
        </div>
      </div>
      <div className="panel report-breakdown">
        <h2>Os números com contexto</h2>
        <div>
          <span>
            Descontos em atendimentos concluídos<b>{money(m.discounts)}</b>
          </span>
          <span>
            Despesas no período<b>{money(m.expenses)}</b>
          </span>
          <span>
            Resultado operacional estimado<b>{money(m.result)}</b>
          </span>
          <span>
            Receita potencial futura (reservas abertas)
            <b>
              {money(
                data.appointments
                  .filter(
                    (a) =>
                      a.start_at > new Date().toISOString() &&
                      ["pending", "confirmed"].includes(a.status),
                  )
                  .reduce((n, a) => n + a.total - a.discount - a.paid, 0),
              )}
            </b>
          </span>
        </div>
        <p className="footnote">
          Receita potencial não é recebimento garantido. O ticket médio
          considera os recebimentos líquidos do período por reserva que recebeu
          pagamento no mesmo período.
        </p>
      </div>
    </>
  );
}
export function Relationship({
  data,
  action,
  busy,
  open,
}: {
  data: Snapshot;
  action: (a: string, p: Row) => Promise<boolean>;
  busy: boolean;
  open: (t: string, v?: Row) => void;
}) {
  const [error, setError] = useState("");
  return (
    <>
      <PageHeading
        eyebrow="MOTIVOS PARA VOLTAR"
        level={2}
        title="Fidelidade e espera"
        subtitle="Fidelidade e lista de espera, com contato feito por você."
        action={
          <Link className="btn" href="/admin/configuracoes">
            Configurar fidelidade <Settings size={16} />
          </Link>
        }
      />
      {error && <p className="error">{error}</p>}
      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>Fidelidade</h2>
            <p>
              {data.settings.loyaltyVisits
                ? `A cada ${data.settings.loyaltyVisits} cortes elegíveis: ${data.settings.loyaltyBenefit}`
                : "Programa desativado. Defina as regras nas configurações para começar."}
            </p>
          </div>
          <Gift size={22} />
        </div>
        {data.settings.loyaltyVisits > 0 &&
          data.customers.map((c) => {
            const all = data.loyalty.filter((l) => l.customer_id === c.id),
              balance =
                all.filter((l) => l.kind === "visit").length -
                all.filter((l) => l.kind === "redemption").length *
                  data.settings.loyaltyVisits;
            if (!all.length) return null;
            return (
              <div className="transaction-row" key={c.id}>
                <span className="avatar">{initials(c.name)}</span>
                <b>{c.name}</b>
                <span>
                  {balance} / {data.settings.loyaltyVisits} visitas
                </span>
                <button
                  className="btn small"
                  disabled={busy || balance < data.settings.loyaltyVisits}
                  onClick={() => {
                    if (window.confirm("Registrar o resgate deste benefício?"))
                      action("loyalty.redeem", { id: c.id }).catch((e) =>
                        setError(e.message),
                      );
                  }}
                >
                  Resgatar
                </button>
              </div>
            );
          })}
      </div>
      <div className="panel waitlist-panel">
        <div className="panel-head">
          <div>
            <h2>Lista de espera</h2>
            <p>
              Interesses registrados no agendamento público. Prioridade por
              ordem de entrada.
            </p>
          </div>
        </div>
        {data.waitlist.length ? (
          data.waitlist.map((w) => (
            <WaitlistRow
              key={w.id}
              w={w}
              data={data}
              busy={busy}
              resolve={() =>
                action("waitlist.resolve", { id: w.id }).catch((e) =>
                  setError(e.message),
                )
              }
            />
          ))
        ) : (
          <Empty
            title="Ninguém na espera por enquanto."
            text="Quando os horários estiverem cheios, seus clientes podem registrar interesse."
          />
        )}
      </div>
    </>
  );
}
function WaitlistRow({
  w,
  data,
  busy,
  resolve,
}: {
  w: Row;
  data: Snapshot;
  busy: boolean;
  resolve: () => void;
}) {
  const [slots, setSlots] = useState<string[]>([]);
  useEffect(() => {
    api(`slots?date=${String(w.date).slice(0, 10)}&services=${w.service_id}`)
      .then((r) =>
        setSlots(
          r.slots.filter((s: string) => {
            const t = clock(s).split(":").map(Number),
              m = t[0] * 60 + t[1];
            return m >= w.start_minute && m <= w.end_minute;
          }),
        ),
      )
      .catch(() => {});
  }, [w]);
  return (
    <div className="transaction-row">
      <Users size={20} />
      <div>
        <b>{w.name}</b>
        <small>
          {String(w.date).slice(0, 10)} · {w.service_name}
        </small>
        <small>
          {slots.length
            ? `Há opções compatíveis: ${slots
                .slice(0, 3)
                .map((s) => clock(s))
                .join(", ")}`
            : "Sem vagas compatíveis neste momento"}
        </small>
      </div>
      <span className="badge">
        {w.status === "waiting" ? "Na espera" : "Contatado"}
      </span>
      {w.status === "waiting" && (
        <button className="btn small" disabled={busy} onClick={resolve}>
          Marcar contatado
        </button>
      )}
      {!data.demo && w.consent && (
        <a
          target="_blank"
          rel="noreferrer"
          className="text-link"
          href={`https://wa.me/55${w.phone}?text=${encodeURIComponent(`Olá, ${w.name}! Sobre seu interesse na agenda da ${data.settings.name}:`)}`}
        >
          WhatsApp <ExternalLink size={14} />
        </a>
      )}
    </div>
  );
}
