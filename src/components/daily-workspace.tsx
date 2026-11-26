"use client";
import { CutPreferences } from "./growth-hub";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CircleCheck,
  CircleDashed,
  Clock3,
  CreditCard,
  ChevronRight,
  ChevronDown,
  ListChecks,
  LockKeyhole,
  Plus,
  Users,
  Wallet,
  Bell,
  Scissors,
} from "lucide-react";
import type { Row, Snapshot } from "@/lib/types";
import { labels } from "@/lib/types";
import { dayKey, clock, addDay } from "@/lib/time";
import { metrics } from "@/lib/metrics";
import { Empty, initials, csvDownload } from "./shared";
import { dailyAppointments } from "@/lib/operational-model";
import { ActionButton, StatusBadge, SectionTitle } from "./product-ui";
import { PrivateValue, PrivacyButton } from "./privacy";
import { setupChecklist } from "@/lib/onboarding";
type Open = (type: string, value?: Row) => void;
export function DailyHome({
  data,
  open,
  action,
  busy,
}: {
  data: Snapshot;
  open: Open;
  action: (name: string, payload: Row) => Promise<boolean>;
  busy: boolean;
}) {
  const [paymentPickerOpen, setPaymentPickerOpen] = useState(false);
  const [showAllPendencies, setShowAllPendencies] = useState(false);
  const now = new Date(),
    { today, next, remaining } = dailyAppointments(data, now),
    m = metrics(data, today, today),
    attended = m.completed.length;
  const todayRows = data.appointments
    .filter((a) => dayKey(a.start_at, data.settings.timezone) === today)
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  const confirmations = data.appointments
    .filter((a) => a.status === "pending")
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  const inProgress = data.appointments.filter(
    (a) => a.status === "confirmed" && a.attendance === "in_progress",
  );
  const unpaid = data.appointments
    .filter(
      (a) =>
        !["cancelled", "no_show"].includes(a.status) &&
        a.paid < a.total - a.discount,
    )
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  const unread = data.notifications.filter((n) => !n.read);
  const pendingCount =
    confirmations.length + inProgress.length + unpaid.length + unread.length;
  const pendingItems = [
    ...confirmations.map((appointment) => ({
      key: `confirm-${appointment.id}`,
      className: "pending",
      title: `Confirmar reserva · ${appointment.customer_name}`,
      detail: `${clock(appointment.start_at, data.settings.timezone)} · ${appointment.services.map((s) => s.name).join(" + ")}`,
      icon: <Clock3 size={17} />,
      onClick: () => open("detail", appointment),
    })),
    ...inProgress.map((appointment) => ({
      key: `finish-${appointment.id}`,
      className: "in-progress",
      title: `Finalizar atendimento · ${appointment.customer_name}`,
      detail: `${clock(appointment.start_at, data.settings.timezone)} · ${appointment.services.map((s) => s.name).join(" + ")}`,
      icon: <Scissors size={17} />,
      onClick: () => open("detail", appointment),
    })),
    ...unpaid.map((appointment) => ({
      key: `payment-${appointment.id}`,
      className: "payment",
      title: `Pagamento pendente · ${appointment.customer_name}`,
      detail: appointment.services.map((s) => s.name).join(" + "),
      icon: <Wallet size={17} />,
      amount: appointment.total - appointment.discount - appointment.paid,
      onClick: () => openPayment(appointment),
    })),
    ...(unread.length
      ? [
          {
            key: "notifications",
            className: "notification",
            title: "Avisos não lidos",
            detail: `${unread.length} atualização${unread.length === 1 ? "" : "ões"} na central`,
            icon: <Bell size={17} />,
            onClick: () => open("notifications"),
          },
        ]
      : []),
  ];
  const steps = data.demo ? [] : setupChecklist(data);
  const completedSteps = steps.filter((step) => step.complete).length;
  const allStepsComplete = steps.length > 0 && completedSteps === steps.length;
  const [showSetup, setShowSetup] = useState(false);
  const openPayment = (appointment: (typeof unpaid)[number]) => {
    setPaymentPickerOpen(false);
    open("payment", appointment);
  };
  return (
    <div className="pocket-home product-home">
      <header className="pocket-heading">
        <div>
          <h1>Visão geral</h1>
          <span>
            {now.toLocaleDateString("pt-BR", {
              timeZone: data.settings.timezone,
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </span>
          <p className="home-subtitle">
            Acompanhe os atendimentos e o desempenho da sua barbearia.
          </p>
        </div>
      </header>
      <div className="home-overview-layout">
        <section
          className={`home-next ${next?.attendance === "in_progress" ? "in-chair" : ""}`}
          aria-labelledby="home-next-title"
        >
          <h2 id="home-next-title">
            {next?.attendance === "in_progress"
              ? "Em atendimento"
              : "Próximo atendimento"}
          </h2>
          {next ? (
            <button
              type="button"
              className="next-person"
              onClick={() => open("detail", next)}
            >
              <span className="next-time">
                <Clock3 size={17} />
                {clock(next.start_at, data.settings.timezone)}
              </span>
              <span>
                <b>{next.customer_name}</b>
                <small>{next.services.map((s) => s.name).join(" + ")}</small>
                {next.professional_name && (
                  <small>Profissional: {next.professional_name}</small>
                )}
              </span>
              <StatusBadge status={next.status} attendance={next.attendance} />
              <ChevronRight size={17} />
            </button>
          ) : (
            <p className="home-next-empty">
              <CalendarDays size={18} /> Nenhum atendimento próximo hoje.
            </p>
          )}
        </section>
        <div className="home-overview-stats">
          <section
            className="home-overview-stat"
            aria-label="Resumo de atendimentos de hoje"
          >
            <div className="home-stat-label">
              <CalendarDays size={15} />
              <span>Atendimentos hoje</span>
            </div>
            <strong>{attended + remaining}</strong>
            <small>
              {attended} concluídos · {remaining} restantes
            </small>
          </section>
          <section
            className="home-overview-stat home-received-stat"
            aria-label="Recebido hoje"
          >
            <div>
              <span className="home-stat-label">
                <Wallet size={15} />
                <span>Recebido hoje</span>
              </span>
              <PrivacyButton />
            </div>
            <strong>
              <PrivateValue value={m.net} />
            </strong>
            <small>Descontadas as devoluções</small>
          </section>
          <section
            className="home-overview-stat"
            aria-label="Clientes cadastrados"
          >
            <div className="home-stat-label">
              <Users size={15} />
              <span>Clientes cadastrados</span>
            </div>
            <strong>{data.customers.length}</strong>
            <small>Na sua base</small>
          </section>
        </div>
      </div>
      <section className="home-quick-actions" aria-label="Ações rápidas">
        <SectionTitle>Ações rápidas</SectionTitle>
        <div className="home-quick-action-list">
          <ActionButton primary onClick={() => open("booking")}>
            <Plus size={17} /> Agendar cliente
          </ActionButton>
          <ActionButton onClick={() => open("block", { date: today })}>
            <LockKeyhole size={17} /> Bloquear horário
          </ActionButton>
          {unpaid.length === 1 ? (
            <ActionButton onClick={() => openPayment(unpaid[0])}>
              <CreditCard size={17} /> Registrar pagamento
            </ActionButton>
          ) : (
            <ActionButton
              disabled={unpaid.length === 0}
              aria-expanded={paymentPickerOpen}
              aria-controls="home-payment-picker"
              onClick={() => setPaymentPickerOpen((value) => !value)}
            >
              <CreditCard size={17} />
              {unpaid.length
                ? "Registrar pagamento"
                : "Sem pagamentos pendentes"}
              {unpaid.length > 0 && <ChevronDown size={16} />}
            </ActionButton>
          )}
        </div>
        {paymentPickerOpen && unpaid.length > 1 && (
          <div
            className="home-payment-picker"
            id="home-payment-picker"
            role="region"
            aria-label="Escolha o atendimento para registrar pagamento"
          >
            {unpaid.slice(0, 6).map((appointment) => (
              <button
                type="button"
                key={appointment.id}
                onClick={() => openPayment(appointment)}
              >
                <span>
                  <b>{appointment.customer_name}</b>
                  <small>
                    {clock(appointment.start_at, data.settings.timezone)} ·{" "}
                    {appointment.services.map((s) => s.name).join(" + ")}
                  </small>
                </span>
                <PrivateValue
                  value={
                    appointment.total - appointment.discount - appointment.paid
                  }
                />
                <ChevronRight size={16} />
              </button>
            ))}
            {unpaid.length > 6 && (
              <Link
                href="/admin/agenda"
                onClick={() => setPaymentPickerOpen(false)}
              >
                Ver os outros {unpaid.length - 6} atendimentos na agenda{" "}
                <ArrowRight size={15} />
              </Link>
            )}
          </div>
        )}
      </section>
      <section
        className="home-pendencies"
        aria-labelledby="home-pendencies-title"
      >
        <SectionTitle>
          <span id="home-pendencies-title">Pendências</span>
        </SectionTitle>
        {pendingCount ? (
          <div className="home-pendencies-content">
            <div className="home-pendency-list">
              {pendingItems
                .slice(0, showAllPendencies ? pendingItems.length : 4)
                .map((item) => (
                  <button
                    type="button"
                    className={`home-pendency ${item.className}`}
                    key={item.key}
                    onClick={item.onClick}
                  >
                    <span className="home-pendency-icon">{item.icon}</span>
                    <span>
                      <b>{item.title}</b>
                      <small>{item.detail}</small>
                    </span>
                    {"amount" in item && (
                      <span className="home-pendency-amount">
                        <PrivateValue value={Number(item.amount)} />
                      </span>
                    )}
                    <ChevronRight size={16} />
                  </button>
                ))}
            </div>
            {pendingItems.length > 4 ? (
              <button
                type="button"
                className="home-pendencies-toggle"
                aria-expanded={showAllPendencies}
                onClick={() => setShowAllPendencies((value) => !value)}
              >
                {showAllPendencies
                  ? "Ver menos"
                  : `Ver todas (${pendingItems.length})`}
                <ChevronDown
                  size={15}
                  className={showAllPendencies ? "is-expanded" : ""}
                />
              </button>
            ) : null}
            {pendingItems.length > 4 && (
              <Link className="home-pendencies-agenda" href="/admin/agenda">
                Abrir agenda completa <ArrowRight size={15} />
              </Link>
            )}
          </div>
        ) : (
          <p className="home-pendencies-empty">
            <CircleCheck size={18} /> Tudo em dia! Nenhuma pendência no momento.
          </p>
        )}
      </section>
      <section className="home-timeline" aria-labelledby="home-timeline-title">
        <SectionTitle
          action={
            <Link className="text-link" href="/admin/agenda">
              Abrir agenda <ArrowRight size={15} />
            </Link>
          }
        >
          <span id="home-timeline-title">Agenda de hoje</span>
        </SectionTitle>
        {todayRows.length ? (
          <ol className="home-timeline-list">
            {todayRows.map((appointment) => {
              const isNext = appointment.id === next?.id;
              const isCurrent = appointment.attendance === "in_progress";
              const nextAction =
                appointment.status === "pending"
                  ? "confirm"
                  : isCurrent
                    ? "complete"
                    : "start";
              return (
                <li
                  className={`home-timeline-entry ${appointment.status} ${isCurrent ? "in-progress" : ""} ${isNext ? "is-next" : ""}`}
                  key={appointment.id}
                >
                  <time dateTime={appointment.start_at}>
                    {clock(appointment.start_at, data.settings.timezone)}
                  </time>
                  <article className="home-timeline-card">
                    <button
                      type="button"
                      className="home-timeline-open"
                      onClick={() => open("detail", appointment)}
                    >
                      <span className="home-timeline-person">
                        <b>{appointment.customer_name}</b>
                        <small>
                          {appointment.services.map((s) => s.name).join(" + ")}
                        </small>
                        {appointment.professional_name && (
                          <small>
                            Profissional: {appointment.professional_name}
                          </small>
                        )}
                      </span>
                      <StatusBadge
                        status={appointment.status}
                        attendance={appointment.attendance}
                      />
                      <ChevronRight size={16} />
                    </button>
                    {isNext &&
                      ["pending", "confirmed"].includes(appointment.status) && (
                        <div className="home-timeline-actions">
                          <ActionButton
                            primary
                            disabled={busy}
                            onClick={() =>
                              action(`appointment.${nextAction}`, {
                                id: appointment.id,
                              }).catch(() => {})
                            }
                          >
                            {busy
                              ? "Salvando…"
                              : nextAction === "confirm"
                                ? "Confirmar reserva"
                                : isCurrent
                                  ? "Finalizar atendimento"
                                  : "Iniciar atendimento"}
                            <ArrowRight size={16} />
                          </ActionButton>
                        </div>
                      )}
                  </article>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="home-timeline-empty">
            <CalendarDays size={19} />
            <span>Nenhum atendimento marcado para hoje.</span>
          </div>
        )}
      </section>
      {!data.demo && steps.length > 0 && (
        <section
          className={`home-setup ${allStepsComplete ? "is-complete" : ""}`}
          aria-labelledby="home-setup-title"
        >
          <header className="home-setup-heading">
            <span className="home-setup-icon">
              <ListChecks size={19} />
            </span>
            <span>
              <b id="home-setup-title">
                {allStepsComplete
                  ? "Configuração inicial concluída"
                  : "Prepare sua barbearia"}
              </b>
              <small>
                {completedSteps} de {steps.length} etapas concluídas
              </small>
            </span>
            {allStepsComplete && (
              <button
                type="button"
                className="text-link"
                aria-expanded={showSetup}
                onClick={() => setShowSetup((value) => !value)}
              >
                {showSetup ? "Recolher" : "Rever configuração"}
                <ChevronDown size={16} />
              </button>
            )}
          </header>
          {(!allStepsComplete || showSetup) && (
            <>
              <div
                className="home-setup-progress"
                role="progressbar"
                aria-label="Progresso da configuração inicial"
                aria-valuemin={0}
                aria-valuemax={steps.length}
                aria-valuenow={completedSteps}
              >
                <span
                  style={{ width: `${(completedSteps / steps.length) * 100}%` }}
                />
              </div>
              <ol className="home-setup-list">
                {steps.map((step) => (
                  <li
                    key={step.id}
                    className={step.complete ? "complete" : "pending"}
                  >
                    <span
                      className="home-setup-status"
                      aria-label={step.complete ? "Concluído" : "Pendente"}
                    >
                      {step.complete ? (
                        <CircleCheck size={19} />
                      ) : (
                        <CircleDashed size={19} />
                      )}
                    </span>
                    <span className="home-setup-copy">
                      <b>{step.title}</b>
                      <small>{step.description}</small>
                    </span>
                    <Link
                      href={step.href}
                      target={step.external ? "_blank" : undefined}
                      rel={step.external ? "noreferrer" : undefined}
                    >
                      {step.complete ? "Revisar" : "Configurar"}
                      <ArrowUpRight size={15} />
                    </Link>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      )}{" "}
    </div>
  );
}
const historyFor = (data: Snapshot, id: string) =>
  data.appointments
    .filter((a) => a.customer_id === id)
    .sort((a, b) => b.start_at.localeCompare(a.start_at));
export function Customers({
  data,
  query,
  open,
}: {
  data: Snapshot;
  query: string;
  open: Open;
}) {
  const [filter, setFilter] = useState("Todos"),
    [limit, setLimit] = useState(12);
  const normalized = query.trim().toLowerCase(),
    digits = normalized.replace(/\D/g, "");
  const rows = data.customers
    .filter(
      (c) =>
        c.name.toLowerCase().includes(normalized) ||
        (digits.length > 0 && c.phone.includes(digits)),
    )
    .filter((c) => {
      const all = historyFor(data, c.id),
        done = all.filter((a) => a.status === "completed");
      if (filter === "Frequentes") return done.length > 1;
      if (filter === "Inativos")
        return (
          done[0] &&
          Date.now() - new Date(done[0].start_at).getTime() > 30 * 86400000
        );
      if (filter === "Pendências")
        return all.some(
          (a) =>
            a.paid < a.total - a.discount &&
            !["cancelled", "no_show"].includes(a.status),
        );
      if (filter === "Faltas") return all.some((a) => a.status === "no_show");
      if (filter === "Novos")
        return (
          dayKey(c.created_at, data.settings.timezone) >=
          addDay(data.today, -30)
        );
      return true;
    });
  // Searching always starts from the first page; raising the limit never hides a match.
  useEffect(() => setLimit(12), [query]);
  const visible = rows.slice(0, limit);
  return (
    <div className="pocket-customers">
      <details className="compact-client-filters">
        <summary>
          Filtrar <span>{filter}</span>
          <ChevronDown size={16} />
        </summary>
        <div className="compact-views">
          {["Todos", "Frequentes", "Inativos"].map((f) => (
            <button
              key={f}
              className={f === filter ? "selected" : ""}
              aria-pressed={f === filter}
              onClick={() => {
                setFilter(f);
                setLimit(12);
              }}
            >
              {f}
            </button>
          ))}
          <details className="advanced-client-filters">
            <summary>Mais filtros</summary>
            {["Novos", "Pendências", "Faltas"].map((f) => (
              <button
                key={f}
                className={f === filter ? "selected" : ""}
                aria-pressed={f === filter}
                onClick={() => {
                  setFilter(f);
                  setLimit(12);
                }}
              >
                {f}
              </button>
            ))}
          </details>
        </div>
      </details>
      <section className="contact-list" aria-label="Lista de clientes">
        {visible.map((c) => {
          const done = historyFor(data, c.id).filter(
            (a) => a.status === "completed",
          );
          return (
            <button
              className="contact-row customer-open"
              key={c.id}
              onClick={() => open("client", c)}
            >
              <span className="avatar">{initials(c.name)}</span>
              <span>
                <b>{c.name}</b>
                <small>
                  {done[0]
                    ? `Última visita: ${new Date(done[0].start_at).toLocaleDateString("pt-BR", { timeZone: data.settings.timezone, day: "2-digit", month: "short" })}`
                    : "Ainda não atendido"}
                </small>
              </span>
              <span className="contact-visits">
                <b>{done.length}</b>
                <small>{done.length === 1 ? "visita" : "visitas"}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          );
        })}
        {!rows.length && (
          <Empty
            title={
              data.customers.length
                ? "Nenhum cliente encontrado."
                : "Nenhum cliente cadastrado."
            }
            text=""
          />
        )}
        {rows.length > limit && (
          <button className="load-more" onClick={() => setLimit(limit + 12)}>
            Mostrar mais clientes
          </button>
        )}
      </section>
      <button
        className="text-link secondary-registration"
        onClick={() => open("customer")}
      >
        <Users size={16} />
        Cadastrar cliente
      </button>
    </div>
  );
}
export function ClientContext({
  client,
  data,
  open,
}: {
  client: Row;
  data: Snapshot;
  open: Open;
}) {
  const history = historyFor(data, client.id),
    done = history.filter((a) => a.status === "completed"),
    last = done[0],
    pending = history.filter(
      (a) =>
        a.paid < a.total - a.discount &&
        !["cancelled", "no_show"].includes(a.status),
    ),
    future = [...history]
      .reverse()
      .find(
        (a) =>
          ["pending", "confirmed"].includes(a.status) &&
          new Date(a.start_at).getTime() > Date.now(),
      );
  const [limit, setLimit] = useState(10),
    [historyMode, setHistoryMode] = useState("Concluídos");
  const shownHistory =
    historyMode === "Concluídos"
      ? done
      : historyMode === "Cancelados e faltas"
        ? history.filter((a) => ["cancelled", "no_show"].includes(a.status))
        : history;
  const services = [
    ...new Set(done.flatMap((a) => a.services.map((s) => s.name))),
  ];
  return (
    <div className="client-context quick-form">
      <div className="detail-person">
        <span className="avatar large">{initials(client.name)}</span>
        <div>
          <h2>{client.name}</h2>
          <p>{client.phone}</p>
          {client.email && <p>{client.email}</p>}
        </div>
      </div>
      <div className="client-facts">
        <div>
          <b>{done.length}</b>
          <span>visitas concluídas</span>
        </div>
        <div>
          <b>
            {last
              ? new Date(last.start_at).toLocaleDateString("pt-BR", {
                  timeZone: data.settings.timezone,
                })
              : "—"}
          </b>
          <span>último atendimento</span>
        </div>
      </div>
      <div className="client-main-actions">
        {!data.demo ? (
          <a
            className="btn primary"
            target="_blank"
            rel="noreferrer"
            href={`https://wa.me/55${client.phone}?text=${encodeURIComponent(`Olá, ${client.name.split(" ")[0]}! Aqui é da ${data.settings.name}.`)}`}
          >
            Abrir WhatsApp <ArrowUpRight size={16} />
          </a>
        ) : (
          <span className="footnote">WhatsApp desativado na demonstração.</span>
        )}
        {future && (
          <button className="btn" onClick={() => open("reschedule", future)}>
            Remarcar próximo <CalendarDays size={16} />
          </button>
        )}
      </div>
      {future && (
        <section className="client-next">
          <SectionTitle>Próximo agendamento</SectionTitle>
          <button
            className="history-item"
            onClick={() => open("detail", future)}
          >
            <span>
              <b>
                {new Date(future.start_at).toLocaleDateString("pt-BR", {
                  timeZone: data.settings.timezone,
                })}{" "}
                · {clock(future.start_at, data.settings.timezone)}
              </b>
              <small>{future.services.map((s) => s.name).join(" + ")}</small>
            </span>
            <StatusBadge status={future.status} />
            <ChevronRight size={16} />
          </button>
        </section>
      )}
      {services.length > 0 && (
        <p className="client-services">
          <span>Serviços realizados</span>
          {services.join(" · ")}
        </p>
      )}
      {client.notes && <blockquote>{client.notes}</blockquote>}
      <CutPreferences customerId={client.id} gallery={data.gallery} />
      {pending.length > 0 && (
        <details className="pocket-disclosure">
          <summary>
            <Wallet size={16} />
            Pendências · {pending.length}
            <ChevronDown size={16} />
          </summary>
          {pending.map((a) => (
            <button
              className="receivable-row"
              key={a.id}
              onClick={() => open("detail", a)}
            >
              <span>
                {new Date(a.start_at).toLocaleDateString("pt-BR", {
                  timeZone: data.settings.timezone,
                })}
              </span>
              <PrivateValue value={a.total - a.discount - a.paid} />
              <ChevronRight size={16} />
            </button>
          ))}
        </details>
      )}
      <h3 className="section-title">Histórico</h3>
      <div className="compact-views history-modes">
        {["Concluídos", "Cancelados e faltas", "Todos"].map((mode) => (
          <button
            key={mode}
            className={historyMode === mode ? "selected" : ""}
            aria-pressed={historyMode === mode}
            onClick={() => {
              setHistoryMode(mode);
              setLimit(10);
            }}
          >
            {mode}
          </button>
        ))}
      </div>
      {shownHistory.slice(0, limit).map((a) => (
        <button
          className="history-item"
          key={a.id}
          onClick={() => open("detail", a)}
        >
          <span>
            <b>
              {new Date(a.start_at).toLocaleDateString("pt-BR", {
                timeZone: data.settings.timezone,
              })}{" "}
              · {clock(a.start_at, data.settings.timezone)}
            </b>
            <small>{a.services.map((s) => s.name).join(" + ")}</small>
          </span>
          <span className={`badge ${a.status}`}>{labels[a.status]}</span>
          <ChevronRight size={15} />
        </button>
      ))}
      {shownHistory.length > limit && (
        <button className="load-more" onClick={() => setLimit(limit + 10)}>
          Mostrar mais atendimentos
        </button>
      )}
      {!shownHistory.length && (
        <Empty title="Nenhum atendimento nesta seleção." text="" />
      )}
      <details className="pocket-disclosure">
        <summary>
          Dados e outras ações <ChevronDown size={16} />
        </summary>
        <button className="btn" onClick={() => open("customer", client)}>
          Editar contato e observações
        </button>
        <button
          className="btn"
          onClick={() =>
            csvDownload("dados-cliente.csv", [
              ["Nome", "Telefone", "E-mail"],
              [client.name, client.phone, client.email],
              [],
              ["Data", "Serviços", "Status", "Recebido"],
              ...history.map((a) => [
                a.start_at,
                a.services.map((s) => s.name).join(" + "),
                labels[a.status],
                (a.paid / 100).toFixed(2),
              ]),
            ])
          }
        >
          Exportar dados
        </button>
        <p className="footnote">A exportação contém os valores completos.</p>
      </details>
    </div>
  );
}
