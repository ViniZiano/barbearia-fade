"use client";
import { usePrivateMoney, PrivacyButton } from "./privacy";
import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCheck,
  CalendarDays,
  Wallet,
} from "lucide-react";
import type { Appointment, Row, Snapshot } from "@/lib/types";
import { labels } from "@/lib/types";
import { clock } from "@/lib/time";
import { api, initials } from "./shared";
export function AppointmentDetail({
  a,
  data,
  open,
  action,
  busy,
}: {
  a: Appointment;
  data: Snapshot;
  open: (t: string, v?: Row) => void;
  action: (a: string, p: Row) => Promise<boolean>;
  busy: boolean;
}) {
  const money = usePrivateMoney();
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [confirm, setConfirm] = useState("");
  const active = ["pending", "confirmed"].includes(a.status),
    balance = Math.max(0, a.total - a.discount - a.paid);
  async function go(cmd: string) {
    setError("");
    try {
      if (cmd === "link") {
        const r = await api("action", {
            action: "token.rotate",
            payload: { id: a.id },
          }),
          url = location.origin + "/reserva/" + r.token;
        try {
          await navigator.clipboard.writeText(url);
          setNotice("Novo link copiado. O anterior foi revogado.");
        } catch {
          setNotice(url);
        }
      } else await action("appointment." + cmd, { id: a.id });
      setConfirm("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="detail-body compact-attendance">
      <div className="detail-person">
        <span className="avatar large">{initials(a.customer_name)}</span>
        <div>
          <h2>{a.customer_name}</h2>
          <p>{a.phone}</p>
        </div>
        <span className={`badge ${a.status}`}>
          {a.attendance === "in_progress" ? "Em atendimento" : labels[a.status]}
        </span>
      </div>
      <div className="attendance-when">
        <b>
          {new Date(a.start_at).toLocaleDateString("pt-BR", {
            timeZone: data.settings.timezone,
          })}{" "}
          · {clock(a.start_at, data.settings.timezone)}–
          {clock(a.end_at, data.settings.timezone)}
        </b>
        <p>{a.services.map((s) => s.name).join(" + ")}</p>
        <span>
          {Math.round(
            (new Date(a.end_at).getTime() - new Date(a.start_at).getTime()) /
              60000,
          )}{" "}
          min · {data.settings.professional}
        </span>
      </div>
      <div className="attendance-balance">
        <span>{balance ? "Pagamentos pendentes" : "Pago"}</span>
        <PrivacyButton />
        <b>{money(balance || a.paid)}</b>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="success" role="status">
          {notice}
        </p>
      )}
      <div className="attendance-main-actions">
        {a.status === "pending" && (
          <button
            className="btn primary wide"
            disabled={busy}
            onClick={() => go("confirm")}
          >
            Confirmar reserva <Check size={17} />
          </button>
        )}
        {a.status === "confirmed" && a.attendance === "not_started" && (
          <button
            className="btn primary wide"
            disabled={busy}
            onClick={() => go("start")}
          >
            Iniciar atendimento <ArrowRight size={17} />
          </button>
        )}
        {a.status === "confirmed" && a.attendance === "in_progress" && (
          <button
            className="btn primary wide"
            disabled={busy}
            onClick={() => go("complete")}
          >
            Finalizar atendimento <CheckCheck size={17} />
          </button>
        )}
        {!["cancelled", "no_show"].includes(a.status) &&
          balance > 0 &&
          a.attendance !== "in_progress" && (
            <button
              className={`btn ${a.status === "completed" ? "primary" : ""}`}
              onClick={() => open("payment", a)}
            >
              <Wallet size={16} />
              Registrar pagamento
            </button>
          )}
        {active && a.attendance === "not_started" && (
          <button className="btn" onClick={() => open("reschedule", a)}>
            <CalendarDays size={16} />
            Remarcar
          </button>
        )}
        {!data.demo && (
          <a
            className="btn"
            target="_blank"
            rel="noreferrer"
            href={`https://wa.me/55${a.phone}?text=${encodeURIComponent(`Olá, ${a.customer_name.split(" ")[0]}! Seu horário na ${data.settings.name} é dia ${new Date(a.start_at).toLocaleDateString("pt-BR", { timeZone: data.settings.timezone })} às ${clock(a.start_at, data.settings.timezone)}. Status: ${labels[a.status]}.`)}`}
          >
            WhatsApp <ArrowUpRight size={16} />
          </a>
        )}
      </div>
      {a.notes && <blockquote>{a.notes}</blockquote>}
      <details className="progressive">
        <summary>
          Mais ações e ajustes <span>Observações, desconto e cancelamento</span>
        </summary>
        <div className="attendance-extra-actions">
          <button className="btn" onClick={() => open("notes", a)}>
            Observações
          </button>
          {!["cancelled", "no_show"].includes(a.status) && (
            <button className="btn" onClick={() => open("discount", a)}>
              Desconto
            </button>
          )}
          <button
            className="btn"
            disabled={busy}
            onClick={() => setConfirm("link")}
          >
            Renovar link pessoal
          </button>
          {active && (
            <>
              <button
                className="btn danger"
                disabled={busy}
                onClick={() => setConfirm("no_show")}
              >
                Marcar falta
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={() => setConfirm("cancel")}
              >
                Cancelar agendamento
              </button>
            </>
          )}
        </div>
        <div className="payment-summary">
          <div>
            <span>Valor contratado</span>
            <b>{money(a.total)}</b>
          </div>
          <div>
            <span>Desconto</span>
            <b>{money(a.discount)}</b>
          </div>
          <div>
            <span>Recebido, após estornos</span>
            <b>{money(a.paid)}</b>
          </div>
        </div>
      </details>
      {confirm && (
        <div
          className="inline-confirm"
          role="group"
          aria-label="Confirmação da alteração"
        >
          <p>
            {confirm === "cancel"
              ? "Cancelar esta reserva e liberar o horário?"
              : confirm === "no_show"
                ? "Registrar falta e liberar o horário?"
                : "Renovar o link? O anterior perderá acesso imediatamente."}
          </p>
          <button
            className="btn"
            disabled={busy}
            onClick={() => setConfirm("")}
          >
            Voltar
          </button>
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => go(confirm)}
          >
            {confirm === "cancel"
              ? "Confirmar cancelamento"
              : confirm === "no_show"
                ? "Confirmar falta"
                : "Renovar link"}
          </button>
        </div>
      )}
      <details className="progressive">
        <summary>Atendimentos anteriores</summary>
        {data.appointments
          .filter(
            (item) =>
              item.customer_id === a.customer_id &&
              item.id !== a.id &&
              item.status === "completed" &&
              new Date(item.start_at) < new Date(a.start_at),
          )
          .sort((x, y) => y.start_at.localeCompare(x.start_at))
          .slice(0, 3)
          .map((item) => (
            <button
              className="history-item"
              key={item.id}
              onClick={() => open("detail", item)}
            >
              <span>
                <b>
                  {new Date(item.start_at).toLocaleDateString("pt-BR", {
                    timeZone: data.settings.timezone,
                  })}
                </b>
                <small>{item.services.map((s) => s.name).join(" + ")}</small>
              </span>
              <ArrowRight size={16} />
            </button>
          ))}
      </details>
      <details className="progressive">
        <summary>Histórico de alterações</summary>
        <div className="audit-list">
          {data.audit
            .filter((r) => r.entity_id === a.id)
            .map((r) => (
              <p key={r.id}>
                <span>
                  {(
                    {
                      "booking.created": "Reserva criada",
                      "booking.confirm": "Reserva confirmada",
                      "booking.start": "Atendimento iniciado",
                      "booking.complete": "Atendimento finalizado",
                      "booking.cancel": "Reserva cancelada",
                      "booking.no_show": "Falta registrada",
                      "booking.reschedule": "Horário remarcado",
                      "booking.notes": "Observações atualizadas",
                      "booking.profile": "Contato atualizado",
                      "booking.discounted": "Desconto alterado",
                      "reservation.link_rotated": "Link renovado",
                    } as Record<string, string>
                  )[r.action] || "Registro atualizado"}
                </span>
                <small>
                  {new Date(r.created_at).toLocaleString("pt-BR", {
                    timeZone: data.settings.timezone,
                  })}
                </small>
              </p>
            ))}
        </div>
      </details>
    </div>
  );
}
