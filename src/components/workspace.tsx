"use client";
import { GrowthHub } from "./growth-hub";
import { NotificationCenter } from "./notification-center";
import { ThemeSettings } from "./theme-settings";
import { ConnectedAccounts } from "./connected-accounts";
import { useNotifications } from "./use-notifications";
import { usePrivateMoney, PrivacyButton } from "./privacy";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  SlidersHorizontal,
  Plus,
  ArrowUpRight,
  CheckCheck,
  Bell,
  Search,
  Scissors,
  LogOut,
  ChevronRight,
  Link2,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import type { Appointment, Row, Snapshot } from "@/lib/types";

import { metrics } from "@/lib/metrics";
import { api, Brand, Connection, Empty, Modal, initials } from "./shared";
import { BrandMark } from "./brand-mark";
import { ActionForm, SettingsForm } from "./forms";
import { Gallery } from "./gallery";
import {
  Agenda,
  AppointmentDetail,
  Finance,
  Reports,
  Relationship,
} from "./admin-views";
import { useFinancialDay } from "./use-financial-day";
import { MoneyPrivacy } from "./privacy";
import { DailyHome, Customers, ClientContext } from "./daily-workspace";
import { Ledger, MovementDetail, RefundFlow, type Movement } from "./ledger";
import { QuickBooking, QuickBlock, QuickPayment } from "./quick-actions";
type Open = (type: string, value?: Row) => void;
type Action = (action: string, payload: Row) => Promise<boolean>;
const navigation = [
  ["inicio", "Início", LayoutDashboard, "/admin"],
  ["agenda", "Agenda", CalendarDays, "/admin/agenda"],
  ["clientes", "Clientes", Users, "/admin/clientes"],
  ["gestao", "Gestão", SlidersHorizontal, "/admin/gestao"],
] as const;
const management = [
  ["financeiro", "Financeiro"],
  ["caixa", "Caixa"],
  ["despesas", "Despesas"],
  ["relatorios", "Relatórios"],
  ["servicos", "Serviços"],
] as const;
const extras = [
  ["crescimento", "Crescimento e relacionamento"],
  ["fidelidade", "Fidelidade e espera"],
  ["galeria", "Acervo de imagens"],
  ["configuracoes", "Configurações"],
] as const;
export function AdminApp({
  section,
  userId,
}: {
  section: string;
  userId: string;
}) {
  return (
    <MoneyPrivacy userId={userId}>
      <Workspace section={section} />
    </MoneyPrivacy>
  );
}
function Workspace({ section }: { section: string }) {
  const money = usePrivateMoney();
  const notifications = useNotifications();
  const notificationTrigger = useRef<HTMLButtonElement>(null);
  const mobileMenuToggle = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const searchParams = useSearchParams();
  const area =
    section === "gestao" ? searchParams.get("area") || "financeiro" : section;
  const primary = ["inicio", "clientes"].includes(section)
    ? section
    : ["agenda", "agendamentos", "notificacoes"].includes(section)
      ? "agenda"
      : "gestao";
  const [data, setData] = useState<Snapshot | null>(null),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [dialog, setDialog] = useState<{
      type: string;
      value?: Row;
      completed?: boolean;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState("");
  const [wide, setWide] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1200px)");
    const sync = () => setWide(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [section]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousFocus = mobileMenuToggle.current;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        sidebarRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    Array.from(
      sidebarRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled])',
      ) ?? [],
    )
      .find((element) => element.getClientRects().length > 0)
      ?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [mobileMenuOpen]);
  const browsing =
    wide && !!dialog && ["detail", "client", "movement"].includes(dialog.type);
  const today = useFinancialDay(data?.settings.timezone);
  const lastFinancialDay = useRef(today);
  const mutation = useRef(false);
  const revision = useRef("");
  const fetching = useRef<Promise<Snapshot> | null>(null);
  const refresh = useCallback(async () => {
    if (fetching.current) return fetching.current;
    const request = (async () => {
      const next: Snapshot = await api("snapshot");
      revision.current = next.revision || "";
      setData(next);
      return next;
    })();
    fetching.current = request;
    try {
      return await request;
    } finally {
      fetching.current = null;
    }
  }, []);
  useEffect(() => {
    if (lastFinancialDay.current !== today) {
      lastFinancialDay.current = today;
      refresh().catch((e) => setError(e.message));
    }
  }, [today, refresh]);
  useEffect(() => {
    let alive = true;
    let polling = false;
    const load = async () => {
      if (document.visibilityState !== "visible" || polling) return;
      polling = true;
      try {
        const next = await api("snapshot/revision");
        if (alive && next.revision !== revision.current) await refresh();
      } catch (e) {
        if (alive) setError((e as Error).message);
      } finally {
        polling = false;
      }
    };
    refresh().catch((e) => {
      if (alive) setError(e.message);
    });
    const timer = setInterval(load, 30000);
    const visible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    setDialog(null);
    setError("");
    if (section === "notificacoes") setDialog({ type: "notifications" });
  }, [section]);
  const open: Open = (type, value) => {
    setError("");
    setDialog({ type, value });
    if (type === "notifications") void notifications.refresh(true);
  };
  const close = useCallback(() => {
    if (!mutation.current) setDialog(null);
  }, []);
  const action: Action = async (name, payload) => {
    if (mutation.current) throw new Error("Aguarde a operação em andamento.");
    mutation.current = true;
    setBusy(true);
    try {
      await api("action", { action: name, payload });
      if (fetching.current) await fetching.current;
      const fresh = await refresh();
      if (name === "appointment.complete") {
        const a = fresh.appointments.find((a) => a.id === payload.id);
        if (a) setDialog({ type: "payment", value: a, completed: true });
      }
      setToast(name === "appointment.complete" ? "" : "Alteração salva.");
      return true;
    } catch (e) {
      setError((e as Error).message);
      throw e;
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  };
  const save = async (name: string, payload: Row) => {
    await action(name, payload);
    if (name === "discount" && dialog?.value?.returnTo === "payment")
      setDialog({ type: "payment", value: dialog.value });
    else setDialog(null);
  };
  if (!data)
    return (
      <>
        <Connection />
        {error ? (
          <div className="centered">
            <p className="error" role="alert">
              {error}
            </p>
            <button
              className="btn"
              onClick={() =>
                refresh()
                  .then(() => setError(""))
                  .catch((e) => setError(e.message))
              }
            >
              Tentar novamente
            </button>
            <a href="/admin/login">Entrar novamente</a>
          </div>
        ) : (
          <div
            className="workspace-loading"
            role="status"
            aria-label="Carregando seu espaço"
          >
            <div className="skeleton-sidebar" />
            <div className="skeleton-content">
              <div />
              <div className="skeleton-metrics">
                <i />
                <i />
                <i />
              </div>
              <div className="skeleton-workbench">
                <i />
                <i />
              </div>
              <span>Carregando sua agenda…</span>
            </div>
          </div>
        )}
      </>
    );
  const titles: Record<string, string> = {
    inicio: "Início",
    agenda: "Agenda",
    clientes: "Clientes",
    gestao: "Gestão",
  };
  const nav = (mobile = false) => (
    <nav
      aria-label={mobile ? "Navegação inferior" : "Navegação principal"}
      className={mobile ? "mobile-nav simple-bottom" : "primary-navigation"}
      inert={mobile && mobileMenuOpen}
    >
      {navigation.map(([key, label, Icon, href]) => (
        <Link
          key={key}
          href={href}
          aria-current={primary === key ? "page" : undefined}
          aria-label={label}
          title={sidebarCollapsed ? label : undefined}
          className={primary === key ? "active" : ""}
          onClick={() => setMobileMenuOpen(false)}
        >
          <Icon size={20} strokeWidth={1.6} />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
  const contextAppointment = dialog?.value?.id
    ? data.appointments.find((a) => a.id === dialog.value?.id)
    : undefined;
  const dialogTitles: Record<string, string> = {
    booking: "Adicionar encaixe",
    detail: "Atendimento",
    client: "Cliente",
    customer: dialog?.value ? "Editar cliente" : "Novo cliente",
    block: "Bloquear horário",
    "block-detail": "Horário bloqueado",
    payment: dialog?.completed ? "Atendimento finalizado" : "Receber pagamento",
    reschedule: "Remarcar atendimento",
    service: "Serviço",
    expense: "Registrar despesa",
    refund: "Registrar devolução",
    movement: "Detalhes da movimentação",
    cash: "Fechar caixa",
    adjustment: "Corrigir conferência",
    notes: "Observações",
    discount: "Aplicar desconto",
    link: "Compartilhar agenda",
    notifications: "Atualizações da agenda",
  };
  return (
    <div
      className={`app-shell focused-app urban-app pocket-app product-app ${browsing ? "has-context" : ""} ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${mobileMenuOpen ? "mobile-menu-open" : ""}`}
    >
      <Connection />
      <aside
        ref={sidebarRef}
        inert={!!dialog && !browsing}
        role={mobileMenuOpen ? "dialog" : undefined}
        aria-modal={mobileMenuOpen ? true : undefined}
        id="admin-sidebar"
        className={`sidebar focused-sidebar ${mobileMenuOpen ? "open" : ""}`}
        aria-label={mobileMenuOpen ? "Mais opções" : "Espaço Fade"}
      >
        <div className="mobile-sheet-heading">
          <span className="mobile-sheet-grabber" aria-hidden="true" />
          <h2>Mais opções</h2>
          <button
            type="button"
            className="mobile-sheet-close"
            aria-label="Fechar menu"
            onClick={() => setMobileMenuOpen(false)}
          >
            <X size={19} />
          </button>
        </div>
        <Link className="sidebar-brand" href="/admin" aria-label="FADE início">
          <span className="sidebar-brand-expanded"><Brand /></span>
          <span className="sidebar-brand-collapsed"><BrandMark /></span>
        </Link>
        <button
          type="button"
          className="sidebar-collapse"
          aria-label={sidebarCollapsed ? "Expandir menu" : "Recolher menu"}
          title={sidebarCollapsed ? "Expandir menu" : "Recolher menu"}
          aria-expanded={!sidebarCollapsed}
          onClick={() => setSidebarCollapsed((value) => !value)}
        >
          {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          <span>{sidebarCollapsed ? "Expandir menu" : "Recolher menu"}</span>
        </button>
        {nav()}
        <div className="sidebar-bottom">
          <Link
            className="sidebar-shortcut mobile-sheet-option"
            href="/admin/gestao?area=configuracoes"
            aria-label="Configurações"
            title={sidebarCollapsed ? "Configurações" : undefined}
            onClick={() => setMobileMenuOpen(false)}
          >
            <SlidersHorizontal size={16} />
            <span>Configurações</span>
          </Link>
          <button
            className="sidebar-shortcut mobile-sheet-option"
            aria-label="Compartilhar agenda"
            title={sidebarCollapsed ? "Compartilhar agenda" : undefined}
            onClick={() => {
              setMobileMenuOpen(false);
              open("link");
            }}
          >
            <Link2 size={16} />
            <span>Compartilhar agenda</span>
            <ArrowUpRight size={15} />
          </button>
          <div className="mobile-sheet-account">
            <span className="avatar dark">
              {initials(data.settings.professional)}
            </span>
            <span>{data.settings.professional}<small>Perfil</small></span>
          </div>
          <button
            className="profile desktop-profile"
            aria-label={sidebarCollapsed ? "Sair da conta" : undefined}
            title={sidebarCollapsed ? "Sair da conta" : undefined}
            onClick={() => {
              setMobileMenuOpen(false);
              return api("logout", {})
                .then(() => (location.href = "/admin/login"))
                .catch((e) => setError(e.message));
            }}
          >
            <span className="avatar dark">{initials(data.settings.professional)}</span>
            <span>
              {data.settings.professional}
              <small>Sair da conta</small>
            </span>
            <LogOut size={17} />
          </button>
          <button
            type="button"
            className="mobile-sheet-logout"
            onClick={() => {
              setMobileMenuOpen(false);
              return api("logout", {})
                .then(() => (location.href = "/admin/login"))
                .catch((e) => setError(e.message));
            }}
          >
            <LogOut size={17} />
            <span>Sair da conta</span>
          </button>
        </div>
      </aside>
      <button
        type="button"
        className="sidebar-scrim"
        aria-hidden="true"
        tabIndex={-1}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setMobileMenuOpen(false)}
      />
      <div className="app-main" inert={(!!dialog && !browsing) || mobileMenuOpen}>
        <header className="topbar focused-topbar">
          <div className="mobile-brand">
            <button
              type="button"
              className="mobile-menu-toggle"
              ref={mobileMenuToggle}
              aria-label={mobileMenuOpen ? "Fechar menu" : "Abrir menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="admin-sidebar"
              onClick={() => setMobileMenuOpen((value) => !value)}
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <Brand />
          </div>
          <div className="desktop-crumb">
            <Scissors size={15} /> <span>Fade /</span> {titles[primary]}
          </div>
          <div className="topbar-right">
            {data.demo && (
              <span className="demo-badge">
                <span />
                Demonstração
              </span>
            )}
            <button
              className="icon-btn updates-button"
              ref={notificationTrigger}
              onClick={() => open("notifications")}
              aria-label={`Notificações${notifications.data?.unread ? `, ${notifications.data.unread} não ${notifications.data.unread === 1 ? "lida" : "lidas"}` : ""}`}
              aria-haspopup="dialog"
              aria-expanded={dialog?.type === "notifications"}
            >
              <Bell size={19} />
              {!!notifications.data?.unread && (
                <span className="notification-count" aria-hidden="true">
                  {notifications.data.unread > 99
                    ? "99+"
                    : notifications.data.unread}
                </span>
              )}
            </button>
          </div>
        </header>
        <main className="content focused-content">
          {error && (
            <div className="error global-error" role="alert">
              {error}
              <button onClick={() => setError("")}>Fechar</button>
            </div>
          )}
          {primary === "inicio" ? (
            <DailyHome data={data} open={open} action={action} busy={busy} />
          ) : primary === "agenda" ? (
            <Agenda data={data} open={open} action={action} busy={busy} />
          ) : primary === "clientes" ? (
            <>
              <div className="pocket-heading">
                <div>
                  <h1>Clientes</h1>
                  <span>{data.customers.length} cadastrados</span>
                </div>
              </div>
              <div className="toolbar">
                <div className="search">
                  <Search size={18} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Nome ou telefone"
                    aria-label="Buscar cliente"
                  />
                </div>
              </div>
              <Link
                className="growth-shortcut"
                href="/admin/gestao?area=crescimento&tab=retorno"
              >
                <span>
                  <Users size={21} />
                  <span>
                    Hora de um reencontro
                    <small>
                      Encontre clientes que estão há um tempo sem voltar.
                    </small>
                  </span>
                </span>
                <ArrowUpRight size={19} />
              </Link>
              <Customers data={data} query={query} open={open} />
            </>
          ) : (
            <>
              <div className="pocket-heading">
                <div>
                  <h1>Gestão</h1>
                </div>
                {area !== "financeiro" && <PrivacyButton />}
              </div>
              <div className="management-navigation pocket-management">
                <Link
                  href="/admin/gestao"
                  className={area === "financeiro" ? "active" : ""}
                >
                  Movimentações
                </Link>
                <Link
                  href="/admin/gestao?area=crescimento"
                  className={area === "crescimento" ? "active" : ""}
                >
                  Crescimento
                </Link>
                <details className="management-more">
                  <summary>Mais opções</summary>
                  <div>
                    {[
                      ...management.filter(([key]) => key !== "financeiro"),
                      ...extras,
                    ].map(([key, title]) => (
                      <Link
                        key={key}
                        href={`/admin/gestao?area=${key}`}
                        onClick={(e) =>
                          e.currentTarget
                            .closest("details")
                            ?.removeAttribute("open")
                        }
                      >
                        {title}
                        <ChevronRight size={14} />
                      </Link>
                    ))}
                  </div>
                </details>
              </div>
              {area === "crescimento" ? (
                <GrowthHub data={data} open={open} refresh={refresh} />
              ) : area === "financeiro" ? (
                <Ledger data={data} open={open} today={today} />
              ) : ["caixa", "despesas"].includes(area) ? (
                <Finance key={area} data={data} section={area} open={open} />
              ) : area === "relatorios" ? (
                <Reports data={data} open={open} today={today} />
              ) : area === "servicos" ? (
                <>
                  <div className="section-toolbar">
                    <h2>Serviços e preços</h2>
                    <button
                      className="btn primary"
                      onClick={() => open("service")}
                    >
                      <Plus size={16} />
                      Novo serviço
                    </button>
                  </div>
                  <div className="service-grid">
                    {data.services.map((s) => (
                      <button
                        className={`service-admin-card ${s.active ? "" : "inactive"}`}
                        key={s.id}
                        onClick={() => open("service", s)}
                      >
                        <div className="service-card-top">
                          <Scissors size={22} />
                          <span className="badge">
                            {s.active ? "Ativo" : "Inativo"}
                          </span>
                        </div>
                        <h3>{s.name}</h3>
                        <p>{s.description}</p>
                        <footer>
                          <b>{money(s.price)}</b>
                          <span>
                            {s.duration} min · +{s.preparation} min preparo
                          </span>
                          <ArrowUpRight size={17} />
                        </footer>
                      </button>
                    ))}
                  </div>
                  {!data.services.length && (
                    <Empty title="Cadastre seu primeiro serviço." />
                  )}
                </>
              ) : area === "configuracoes" ? (
                <>
                  <Link
                    className="growth-shortcut"
                    href="/admin/gestao?area=crescimento&tab=agenda"
                  >
                    <span>
                      <CalendarDays size={20} />
                      <span>
                        Um expediente para cada dia
                        <small>
                          Configure horários e pausas por profissional na Agenda
                          inteligente.
                        </small>
                      </span>
                    </span>
                    <ArrowUpRight size={18} />
                  </Link>
                  <ThemeSettings />
                  <ConnectedAccounts audience="admin" />
                  <SettingsForm
                    data={data}
                    save={(p) => action("settings", p).then(() => {})}
                  />
                </>
              ) : area === "galeria" ? (
                <Gallery
                  data={data}
                  refresh={() => refresh().then(() => {})}
                  onDelete={(id) => action("gallery.delete", { id })}
                />
              ) : area === "fidelidade" ? (
                <Relationship
                  data={data}
                  action={action}
                  busy={busy}
                  open={open}
                />
              ) : (
                <Empty title="Escolha uma área de gestão." />
              )}
            </>
          )}
        </main>
      </div>
      {nav(true)}
      {toast && (
        <div className="toast" role="status">
          <CheckCheck size={18} />
          {toast}
        </div>
      )}
      {dialog?.type === "notifications" && (
        <NotificationCenter
          controller={notifications}
          returnFocus={() => notificationTrigger.current?.focus()}
          onClose={close}
          onOpen={async (appointmentId) => {
            const fresh = await refresh();
            const related = fresh.appointments.find(
              (a) => a.id === appointmentId,
            );
            if (!related)
              throw Error("O atendimento não está mais disponível.");
            open("detail", related);
            requestAnimationFrame(() =>
              document.querySelector<HTMLElement>(".context-panel")?.focus(),
            );
          }}
        />
      )}
      {dialog && dialog.type !== "notifications" && (
        <Modal
          contextual
          docked={browsing}
          title={dialogTitles[dialog.type] || "Editar registro"}
          onClose={close}
        >
          {dialog.type === "booking" ? (
            <QuickBooking
              data={data}
              context={dialog.value}
              onBusyChange={(value) => {
                mutation.current = value;
              }}
              onSuccess={() => {
                setDialog(null);
                refresh().catch((e) => setError(e.message));
                setToast("Agendamento salvo na agenda.");
              }}
            />
          ) : dialog.type === "block" ? (
            <QuickBlock data={data} context={dialog.value} save={save} />
          ) : dialog.type === "block-detail" ? (
            <BlockContext value={dialog.value!} save={save} />
          ) : dialog.type === "payment" ? (
            <QuickPayment
              key={dialog.value?.id}
              a={contextAppointment || (dialog.value as Appointment)}
              completed={dialog.completed}
              save={save}
              later={close}
              onDiscount={() =>
                open("discount", {
                  ...(contextAppointment || dialog.value),
                  returnTo: "payment",
                })
              }
            />
          ) : dialog.type === "movement" ? (
            <MovementDetail
              movement={dialog.value as Movement}
              data={data}
              open={open}
            />
          ) : dialog.type === "refund" ? (
            <RefundFlow
              zone={data.settings.timezone}
              payment={
                data.payments.find((p) => p.id === dialog.value?.id) ||
                dialog.value!
              }
              save={save}
            />
          ) : dialog.type === "detail" ? (
            <AppointmentDetail
              key={dialog.value?.id}
              a={contextAppointment || (dialog.value as Appointment)}
              data={data}
              open={open}
              action={action}
              busy={busy}
            />
          ) : dialog.type === "client" ? (
            <ClientContext
              key={dialog.value?.id}
              client={
                data.customers.find((c) => c.id === dialog.value?.id) ||
                dialog.value!
              }
              data={data}
              open={open}
            />
          ) : (
            <ActionForm
              key={dialog.type + (dialog.value?.id || "")}
              type={dialog.type}
              value={dialog.value}
              data={data}
              save={save}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
function BlockContext({
  value,
  save,
}: {
  value: Row;
  save: (a: string, p: Row) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <div className="quick-form">
      <h2>{value.reason}</h2>
      <p className="context-intro">
        {new Date(value.start_at).toLocaleString("pt-BR")} até{" "}
        {new Date(value.end_at).toLocaleString("pt-BR")}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button
        className="btn wide"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await save("unblock", { id: value.id });
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Remover bloqueio e liberar horário
      </button>
    </div>
  );
}
