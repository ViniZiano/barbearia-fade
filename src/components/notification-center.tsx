"use client";
import { useEffect, useId, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Bell,
  CalendarPlus,
  CalendarX,
  CalendarClock,
  CalendarCheck,
  Clock,
  Wallet,
  CheckCheck,
  X,
  LoaderCircle,
  ChevronDown,
  History,
} from "lucide-react";
import {
  notificationAge,
  notificationDay,
  notificationDescription,
} from "@/lib/notification-model";
import type { Row } from "@/lib/types";
import { api } from "./shared";
import { usePrivateMoney } from "./privacy";
import { labels } from "@/lib/types";
import type { NotificationController } from "./use-notifications";
import styles from "./notifications.module.css";
const icons: Record<string, typeof Bell> = {
  booking_created: CalendarPlus,
  booking_pending: CalendarClock,
  booking_cancelled: CalendarX,
  booking_rescheduled: CalendarClock,
  slot_released: CalendarCheck,
  upcoming: Clock,
  payment_pending: Wallet,
};
export function NotificationCenter({
  controller: c,
  onClose,
  onOpen,
  returnFocus,
}: {
  controller: NotificationController;
  onClose: () => void;
  onOpen: (appointmentId: string) => Promise<void>;
  returnFocus: () => void;
}) {
  const privateMoney = usePrivateMoney();
  const panel = useRef<HTMLElement>(null),
    titleId = useId(),
    [now, setNow] = useState(new Date()),
    [opening, setOpening] = useState(""),
    [contextError, setContextError] = useState("");
  const closeRef = useRef(onClose);
  const navigating = useRef(false);
  const returnFocusRef = useRef(returnFocus);
  returnFocusRef.current = returnFocus;
  closeRef.current = onClose;
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key === "Tab") {
        const nodes = Array.from(
          panel.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled),a[href],select:not(:disabled),summary",
          ) || [],
        ).filter((n) => n.getClientRects().length > 0);
        const first = nodes[0],
          last = nodes.at(-1);
        if (!nodes.length) {
          event.preventDefault();
          panel.current?.focus();
        } else if (
          event.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === panel.current)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", key);
      clearInterval(timer);
      if (!navigating.current)
        requestAnimationFrame(() => returnFocusRef.current());
    };
  }, []);
  const items = c.data?.items || [],
    zone = c.data?.timezone || "America/Recife";
  const groups = ["Hoje", "Ontem", "Anteriores"]
    .map((name) => ({
      name,
      items: items.filter(
        (n) => notificationDay(n.created_at, zone, now) === name,
      ),
    }))
    .filter((g) => g.items.length);
  const run = async (operation: string, n: Row) => {
    setContextError("");
    try {
      const result = await c.mutate({
        operation,
        id: n.id,
        revision: n.event_count,
      });
      if (operation === "read" && result.appointmentId) {
        setOpening(n.id);
        navigating.current = true;
        await onOpen(result.appointmentId);
      }
      if (operation === "archive" || operation === "restore")
        panel.current?.focus({ preventScroll: true });
    } catch (e) {
      navigating.current = false;
      setContextError((e as Error).message);
    } finally {
      setOpening("");
    }
  };
  return (
    <div
      className={styles.backdrop}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !c.busy && !opening) onClose();
      }}
    >
      <section
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles.panel}
      >
        <header className={styles.header}>
          <div>
            <h2 id={titleId}>Notificações</h2>
            <span aria-live="polite">
              {c.data
                ? `${c.data.unread} não ${c.data.unread === 1 ? "lida" : "lidas"}`
                : c.loading
                  ? "Consultando…"
                  : "Indisponível"}
            </span>
          </div>
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Fechar notificações"
            onClick={onClose}
            disabled={!!opening || c.busy}
          >
            <X size={20} />
          </button>
        </header>
        <div className={styles.toolbar}>
          <button
            type="button"
            className={styles.textButton}
            disabled={c.busy || !!opening}
            onClick={() => c.setArchived(!c.archived)}
          >
            {c.archived ? "Voltar às notificações" : "Arquivadas"}
          </button>
          {!c.archived && (
            <button
              type="button"
              className={styles.textButton}
              disabled={!c.data?.unread || c.busy || !!opening}
              onClick={() => {
                setContextError("");
                void c
                  .mutate({ operation: "read_all", before: c.data!.asOf })
                  .catch((e) => setContextError(e.message));
              }}
            >
              <CheckCheck size={15} />
              Marcar todas como lidas
            </button>
          )}
        </div>
        {(c.error || contextError) && (
          <div className={styles.error} role="alert">
            {contextError || c.error}
            <button
              type="button"
              onClick={() => {
                setContextError("");
                void c.refresh(true);
              }}
            >
              Tentar atualizar
            </button>
          </div>
        )}
        <div className={styles.scroll}>
          {c.loading ? (
            <div className={styles.loading} role="status">
              <LoaderCircle size={18} className={styles.spin} />
              Buscando notificações…
              {[1, 2, 3].map((n) => (
                <i key={n} />
              ))}
            </div>
          ) : !items.length && c.error ? (
            <div className={styles.empty}>
              <Bell size={28} />
              <h3>Não foi possível carregar os avisos.</h3>
              <p>Tente atualizar para consultar suas notificações.</p>
            </div>
          ) : !items.length ? (
            <div className={styles.empty}>
              <CheckCheck size={28} />
              <h3>
                {c.archived
                  ? "Nenhuma notificação arquivada."
                  : "Você está em dia."}
              </h3>
              {!c.archived && <p>Nenhuma notificação nova.</p>}
            </div>
          ) : (
            groups.map((group) => (
              <section
                key={group.name}
                aria-label={group.name}
                className={styles.group}
              >
                <h3>{group.name}</h3>
                <ul>
                  {group.items.map((n) => {
                    const Icon = icons[n.kind] || Bell,
                      fullDate = new Date(n.created_at).toLocaleString(
                        "pt-BR",
                        { timeZone: zone },
                      );
                    return (
                      <li
                        key={n.id}
                        className={`${styles.row} ${n.read ? "" : styles.unread}`}
                        data-notification-id={n.id}
                      >
                        <span
                          className={`${styles.eventIcon} ${n.kind === "booking_cancelled" ? styles.cancelled : ""}`}
                        >
                          <Icon size={18} aria-hidden="true" />
                        </span>
                        <div className={styles.content}>
                          <button
                            type="button"
                            className={styles.open}
                            disabled={c.busy || !!opening}
                            onClick={() => void run("read", n)}
                          >
                            <span className={styles.title}>
                              {n.title}
                              {!n.read && (
                                <span
                                  className={styles.dot}
                                  aria-label="Não lida"
                                />
                              )}
                            </span>
                            <span className={styles.description}>
                              {notificationDescription(n, zone, now)}
                            </span>
                            <time
                              dateTime={new Date(n.created_at).toISOString()}
                              title={fullDate}
                            >
                              {notificationAge(n.created_at, zone, now)}
                            </time>
                            {typeof n.payload?.total === "number" && (
                              <small>
                                Valor previsto: {privateMoney(n.payload.total)}{" "}
                                ·{" "}
                                {labels[
                                  n.appointment_status || n.payload.status
                                ] || n.payload.status}
                              </small>
                            )}
                            {n.kind === "booking_pending" &&
                              typeof n.payload?.total !== "number" &&
                              n.appointment_status !== "pending" && (
                                <small>
                                  Estado atual:{" "}
                                  {(
                                    {
                                      confirmed: "confirmado",
                                      cancelled: "cancelado",
                                      completed: "concluído",
                                      no_show: "não compareceu",
                                    } as Record<string, string>
                                  )[n.appointment_status] ||
                                    n.appointment_status}
                                </small>
                              )}
                            {!n.related_id && (
                              <small>Sem atendimento vinculado</small>
                            )}
                            {opening === n.id && (
                              <small role="status">Abrindo atendimento…</small>
                            )}
                          </button>
                          {n.event_count > 1 && (
                            <NotificationHistory
                              notification={n}
                              zone={zone}
                              now={now}
                            />
                          )}
                        </div>
                        <button
                          type="button"
                          className={styles.archive}
                          aria-label={`${c.archived ? "Restaurar" : "Arquivar"}: ${n.title}`}
                          title={
                            c.archived
                              ? "Restaurar notificação"
                              : "Arquivar notificação"
                          }
                          disabled={c.busy || !!opening}
                          onClick={() =>
                            void run(c.archived ? "restore" : "archive", n)
                          }
                        >
                          {c.archived ? (
                            <ArchiveRestore size={16} />
                          ) : (
                            <Archive size={16} />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
          {c.data?.nextCursor && (
            <button
              type="button"
              className={styles.more}
              disabled={c.moreBusy || c.busy}
              onClick={() => void c.more()}
            >
              {c.moreBusy ? (
                <LoaderCircle className={styles.spin} size={15} />
              ) : (
                <ChevronDown size={15} />
              )}
              Carregar mais
            </button>
          )}
        </div>
        <footer className={styles.footer}>
          <details>
            <summary>Preferências de avisos</summary>
            <label>
              Lembrar atendimento
              <select
                aria-label="Lembrar atendimento"
                value={c.data?.upcomingMinutes || 0}
                disabled={c.busy || !c.data}
                onChange={(e) => {
                  void c
                    .mutate({
                      operation: "preferences",
                      upcomingMinutes: Number(e.target.value),
                    })
                    .catch((err) => setContextError(err.message));
                }}
              >
                <option value={0}>Desativado</option>
                <option value={10}>10 minutos antes</option>
                <option value={15}>15 minutos antes</option>
                <option value={30}>30 minutos antes</option>
              </select>
            </label>
            <p>
              Lembretes aparecem enquanto o sistema está aberto. Pagamentos não
              recebidos são avisados após 30 minutos da conclusão.
            </p>
          </details>
          <span>Atualização automática a cada 20 segundos.</span>
        </footer>
      </section>
    </div>
  );
}
function NotificationHistory({
  notification: n,
  zone,
  now,
}: {
  notification: Row;
  zone: string;
  now: Date;
}) {
  const [expanded, setExpanded] = useState(false),
    [items, setItems] = useState<Row[] | null>(null),
    [error, setError] = useState(""),
    id = useId();
  useEffect(() => {
    setItems(null);
  }, [n.event_count]);
  useEffect(() => {
    let active = true;
    if (expanded && !items) {
      setError("");
      api("notifications/history?id=" + encodeURIComponent(n.id))
        .then((r) => {
          if (active) setItems(r.items);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }
    return () => {
      active = false;
    };
  }, [expanded, items, n.id, n.event_count]);
  return (
    <div className={styles.history}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded(!expanded)}
      >
        <History size={13} />
        {n.event_count} alterações · {expanded ? "Ocultar" : "Ver histórico"}
      </button>
      {expanded && (
        <div id={id}>
          {error ? (
            <p role="alert">{error}</p>
          ) : items ? (
            items.map((event) => (
              <div key={event.id}>
                <p>{notificationDescription(event, zone, now)}</p>
                <time dateTime={new Date(event.created_at).toISOString()}>
                  {new Date(event.created_at).toLocaleString("pt-BR", {
                    timeZone: zone,
                  })}
                </time>
              </div>
            ))
          ) : (
            <p role="status">Carregando histórico…</p>
          )}
        </div>
      )}
    </div>
  );
}
