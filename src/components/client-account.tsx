"use client";
import { useCallback, useEffect, useRef, useState, useId } from "react";
import { readBookingDraft } from "@/lib/booking-draft";
import { AuthSwitch } from "./auth-switch";
import { BrandLogo } from "./brand-mark";
import { GoogleButton, googleErrors } from "./google-button";
import { ConnectedAccounts } from "./connected-accounts";
import { GoogleOnboarding } from "./google-onboarding";
import {
  ArrowRight,
  Plus,
  LogOut,
  CalendarDays,
  Clock,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  ShieldCheck,
  LoaderCircle,
  ArrowLeft,
} from "lucide-react";
import type { Row } from "@/lib/types";
import { money, labels } from "@/lib/types";
import { addDay, clock, dayKey } from "@/lib/time";
import {
  clientRegisterSchema,
  clientLoginSchema,
  clientRecoverSchema,
} from "@/lib/client-schemas";
import { formatBookingPhone, slotPeriods } from "@/lib/public-booking-model";
import { reservationToken } from "@/lib/client-model";
import { api, Connection, download } from "./shared";
import styles from "./client-account.module.css";
type Mode = "login" | "register" | "recover";
function Password({
  label = "Senha",
  name = "password",
  complete = "current-password",
  required = true,
  error,
}: {
  label?: string;
  name?: string;
  complete?: string;
  required?: boolean;
  error?: string;
}) {
  const [visible, setVisible] = useState(false),
    inputId = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={inputId}>{label}</label>
      <span className={styles.password}>
        <input
          id={inputId}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={complete}
          required={required}
          maxLength={128}
          aria-invalid={!!error}
          aria-describedby={error ? inputId + "-error" : undefined}
        />
        <button
          type="button"
          aria-label={`${visible ? "Ocultar" : "Mostrar"} ${label.toLowerCase()}`}
          onClick={() => setVisible(!visible)}
        >
          <span aria-hidden="true">
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </span>
        </button>
      </span>
      {error && (
        <span className={styles.fieldError} id={inputId + "-error"}>
          {error}
        </span>
      )}
    </div>
  );
}
export function ClientAccount({
  initialMode = "login",
  authConfig,
}: {
  initialMode?: Mode;
  authConfig?: { googleEnabled: boolean; recoveryEnabled: boolean };
}) {
  const [mode, setMode] = useState<Mode>(initialMode),
    [emailLogin, setEmailLogin] = useState(false),
    [hasDraft, setHasDraft] = useState(false),
    [demo, setDemo] = useState(false),
    [data, setData] = useState<Row | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [tab, setTab] = useState("Meus horários"),
    [historyCount, setHistoryCount] = useState(20),
    [recovery, setRecovery] = useState<{
      code: string;
      next: "login" | "account";
    } | null>(null),
    [pending, setPending] = useState<Row | null>(null),
    [claim, setClaim] = useState(false),
    [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const lock = useRef(false),
    generation = useRef(0),
    proofGeneration = useRef(0),
    heading = useRef<HTMLHeadingElement>(null),
    authForm = useRef<HTMLFormElement>(null);
  const load = useCallback(async () => {
    const version = ++generation.current;
    const me = await api("client/me");
    if (version !== generation.current) return;
    setDemo(!!me.demo);
    setHasDraft(!!readBookingDraft());
    if (!me.account) {
      setData(null);
      return;
    }
    const next = await api("client/dashboard");
    if (version === generation.current) setData(next);
  }, []);
  useEffect(() => {
    const message =
      googleErrors[
        new URLSearchParams(location.search).get("auth_error") || ""
      ];
    if (message) setError(message);
  }, []);
  useEffect(() => {
    let active = true;
    load()
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      generation.current++;
    };
  }, [load]);
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === "visible" && !lock.current)
        void load().catch((e) => setError(e.message));
    };
    const timer = setInterval(sync, 30000);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [load]);
  useEffect(() => {
    if (!loading) heading.current?.focus({ preventScroll: true });
  }, [mode, tab, loading, recovery, !!data]);
  useEffect(() => {
    if (initialMode !== "register") return;
    let saved: Row | null = null;
    try {
      saved = JSON.parse(sessionStorage.getItem("ph-confirmation") || "null");
    } catch {}
    const proofVersion = proofGeneration.current;
    if (saved?.token)
      api("reservation?token=" + encodeURIComponent(saved.token))
        .then((r) => {
          if (proofVersion === proofGeneration.current)
            setPending({ token: saved!.token, ...r });
        })
        .catch(() => {});
  }, [initialMode]);
  useEffect(() => {
    if (!pending || mode !== "register" || loading) return;
    for (const name of ["name", "phone", "email"]) {
      const input = authForm.current?.elements.namedItem(
        name,
      ) as HTMLInputElement | null;
      if (input && !input.value)
        input.value =
          name === "phone"
            ? formatBookingPhone(pending.customer?.phone || "")
            : pending.customer?.[name] || "";
    }
  }, [pending, mode, loading]);
  function forgetReservationProof() {
    proofGeneration.current++;
    setPending(null);
    setClaim(false);
    try {
      sessionStorage.removeItem("ph-confirmation");
    } catch {}
  }
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    generation.current++;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function switchMode(next: Mode) {
    setMode(next);
    setError("");
    setNotice("");
    setFormErrors({});
    authForm.current?.reset();
  }
  const profile = data?.account,
    zone = data?.settings.timezone || "America/Recife",
    rows: Row[] = data?.appointments || [],
    now = Date.now();
  const future = rows
    .filter(
      (a) =>
        ["pending", "confirmed"].includes(a.status) &&
        new Date(a.end_at).getTime() > now,
    )
    .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at));
  const past = rows.filter((a) => !future.some((f) => f.id === a.id));
  if (!loading && !profile && !recovery && mode === "login" && !error)
    return (
      <AuthSwitch
        notice={notice}
        googleEnabled={authConfig?.googleEnabled}
        signupEnabled={authConfig?.recoveryEnabled}
      />
    );
  return (
    <div className={styles.shell}>
      <Connection />
      <header className={styles.header}>
        <a
          className={`${styles.brand} fade-public-brand`}
          href="/cliente"
          aria-label="Fade, Minha Conta"
        >
          <BrandLogo />
        </a>
        <div>
          {!profile && (
            <a className={styles.headerLink} href="/agendar">
              <Plus size={16} />
              Agendar
            </a>
          )}
          {profile && (
            <button
              className={styles.signOut}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api("client/logout", {});
                  forgetReservationProof();
                  setData(null);
                  setRecovery(null);
                  switchMode("login");
                })
              }
              aria-label="Sair da Minha Conta"
            >
              <LogOut size={17} />
              <span>Sair</span>
            </button>
          )}
        </div>
      </header>
      <main
        className={`${styles.main} ${!profile || recovery ? styles.authMain : ""}`}
      >
        {demo && (
          <p className={styles.demo}>
            Demonstração · use apenas dados de teste.
          </p>
        )}
        {error && (
          <div className={styles.error} role="alert">
            {error}
            {loading === false && !data && (
              <button
                className={styles.textButton}
                onClick={() => void run(load)}
              >
                Tentar novamente
              </button>
            )}
          </div>
        )}
        {notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}
        {loading ? (
          <div className={styles.loading} role="status">
            <LoaderCircle className={styles.spin} size={22} />
            Abrindo seu espaço…
          </div>
        ) : recovery ? (
          <section className={styles.recovery}>
            <ShieldCheck size={30} />
            <h1 ref={heading} tabIndex={-1}>
              Guarde seu código.
            </h1>
            <p>
              Ele permite recuperar sua conta se você esquecer a senha. Este
              código aparece uma única vez.
            </p>
            <label className={styles.field}>
              Código de recuperação
              <input
                className={styles.recoveryCode}
                readOnly
                value={recovery.code}
                autoComplete="off"
              />
            </label>
            <div className={styles.actions}>
              <button
                className={styles.secondary}
                onClick={() => {
                  if (!navigator.clipboard?.writeText) {
                    setError("Não foi possível copiar. Use a opção de baixar.");
                    return;
                  }
                  void navigator.clipboard
                    .writeText(recovery.code)
                    .then(() => setNotice("Código copiado."))
                    .catch(() =>
                      setError(
                        "Não foi possível copiar. Use a opção de baixar.",
                      ),
                    );
                }}
              >
                <Copy size={16} />
                Copiar código
              </button>
              <button
                className={styles.secondary}
                onClick={() =>
                  download(
                    "fade-recuperacao.txt",
                    new Blob(
                      [
                        `Fade — Código pessoal de recuperação\n${recovery.code}\nGuarde em local seguro. Não compartilhe.\n`,
                      ],
                      { type: "text/plain;charset=utf-8" },
                    ),
                  )
                }
              >
                <Download size={16} />
                Baixar código
              </button>
            </div>
            <p className={styles.hint}>
              Não compartilhe este código. Um novo código substitui o anterior.
            </p>
            <button
              className={styles.primary}
              disabled={busy}
              onClick={() => {
                const next = recovery.next;
                setRecovery(null);
                if (next === "login") {
                  setData(null);
                  switchMode("login");
                  setNotice("Acesso atualizado. Entre com sua senha.");
                } else void run(load);
              }}
            >
              {recovery.next === "account"
                ? "Ir para Minha Conta"
                : "Ir para entrar"}
              <ArrowRight size={17} />
            </button>
          </section>
        ) : !profile ? (
          <section>
            <span className={styles.kicker}>MINHA CONTA</span>
            <h1 ref={heading} tabIndex={-1}>
              {mode === "login"
                ? "Seus horários, aqui."
                : mode === "register"
                  ? "Seu próximo corte começa aqui."
                  : "Vamos recuperar seu acesso."}
            </h1>
            <p className={styles.lead}>
              {mode === "login"
                ? "Entre para acompanhar seus agendamentos."
                : mode === "register"
                  ? "Crie sua conta e encontre suas reservas em um só lugar."
                  : "Use o código de recuperação que você guardou ao criar sua conta."}
            </p>
            {mode !== "recover" ? (
              <nav className={styles.authTabs} aria-label="Acesso à conta">
                {(["login", "register"] as Mode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-current={mode === m ? "page" : undefined}
                    className={mode === m ? styles.active : ""}
                    onClick={() =>
                      m === "register"
                        ? location.assign("/cliente/cadastro")
                        : switchMode(m)
                    }
                  >
                    {m === "login" ? "Entrar" : "Criar conta"}
                  </button>
                ))}
              </nav>
            ) : (
              <button
                className={styles.textButton}
                onClick={() => switchMode("login")}
              >
                <ArrowLeft size={15} />
                Voltar para entrar
              </button>
            )}
            {mode !== "recover" && (
              <div className={styles.googleEntry}>
                <GoogleButton audience="client" />
              </div>
            )}
            {mode === "login" && (
              <button
                type="button"
                className={styles.textButton}
                onClick={() => {
                  setEmailLogin((v) => !v);
                  setFormErrors({});
                }}
              >
                {emailLogin ? "Entrar com WhatsApp" : "Entrar com e-mail"}
              </button>
            )}
            {mode === "login" && emailLogin && (
              <p className={styles.hint}>
                <a href="/cliente/recuperar-email">
                  Recuperar acesso pelo e-mail
                </a>
              </p>
            )}
            <form
              ref={authForm}
              onChangeCapture={(event) => {
                const name =
                  event.target instanceof HTMLInputElement
                    ? event.target.name
                    : "";
                if (name)
                  setFormErrors((previous) =>
                    previous[name] ? { ...previous, [name]: "" } : previous,
                  );
              }}
              key={mode}
              noValidate
              className={styles.authForm}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget),
                  values = {
                    name: String(f.get("name") || ""),
                    phone: String(f.get("phone") || ""),
                    email: String(f.get("email") || ""),
                    password: String(f.get("password") || ""),
                    recoveryCode: String(f.get("recoveryCode") || ""),
                    ...(pending && claim ? { claimToken: pending.token } : {}),
                  };
                const parsed = (
                  mode === "register"
                    ? clientRegisterSchema
                    : mode === "recover"
                      ? clientRecoverSchema
                      : clientLoginSchema
                ).safeParse(
                  mode === "login"
                    ? {
                        password: values.password,
                        ...(emailLogin
                          ? { email: values.email }
                          : { phone: values.phone }),
                      }
                    : values,
                );
                if (!parsed.success) {
                  const errors: Record<string, string> = {};
                  for (const i of parsed.error.issues)
                    errors[String(i.path[0])] = i.message;
                  setFormErrors(errors);
                  authForm.current
                    ?.querySelector<HTMLInputElement>(
                      `[name="${Object.keys(errors)[0]}"]`,
                    )
                    ?.focus();
                  return;
                }
                setFormErrors({});
                void run(async () => {
                  if (mode === "register") {
                    const result = await api("client/register", parsed.data);
                    setNotice(result.message);
                  } else if (mode === "recover") {
                    const result = await api("client/recover", parsed.data);
                    forgetReservationProof();
                    setData(null);
                    setRecovery({ code: result.recoveryCode, next: "login" });
                  } else {
                    await api("client/login", parsed.data);
                    await load();
                  }
                });
              }}
            >
              {mode === "register" && (
                <AccountField
                  label="Nome"
                  name="name"
                  autoComplete="name"
                  error={formErrors.name}
                  maxLength={100}
                />
              )}
              {mode === "login" && emailLogin ? (
                <AccountField
                  label="E-mail"
                  name="email"
                  type="email"
                  autoComplete="username"
                  error={formErrors.email}
                />
              ) : (
                <AccountField
                  label="WhatsApp com DDD"
                  name="phone"
                  type="tel"
                  autoComplete="tel-national"
                  error={formErrors.phone}
                  mask
                />
              )}
              {mode === "register" && (
                <AccountField
                  label="E-mail (opcional)"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required={false}
                  error={formErrors.email}
                />
              )}
              {mode === "recover" && (
                <AccountField
                  label="Código de recuperação"
                  name="recoveryCode"
                  autoComplete="off"
                  error={formErrors.recoveryCode}
                />
              )}
              <Password
                label={mode === "recover" ? "Nova senha" : "Senha"}
                error={formErrors.password}
                complete={
                  mode === "login" ? "current-password" : "new-password"
                }
              />
              {mode !== "login" && (
                <p className={styles.hint}>
                  Use pelo menos 12 caracteres. Você pode usar uma frase como
                  senha.
                </p>
              )}
              {mode === "register" && pending && (
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={claim}
                    onChange={(e) => setClaim(e.target.checked)}
                  />
                  Adicionar a reserva feita agora à minha conta.
                </label>
              )}
              <button className={styles.primary} disabled={busy}>
                {busy ? (
                  <LoaderCircle size={17} className={styles.spin} />
                ) : null}
                {mode === "login"
                  ? "Entrar na Minha Conta"
                  : mode === "register"
                    ? "Criar minha conta"
                    : "Atualizar senha"}
                <ArrowRight size={17} />
              </button>
            </form>
            {mode === "login" && (
              <button
                className={styles.textButton}
                onClick={() => location.assign("/cliente/recuperar-email")}
              >
                Esqueci minha senha
              </button>
            )}
            {mode === "login" && (
              <button
                className={styles.textButton}
                onClick={() => switchMode("recover")}
              >
                Tenho um código de recuperação
              </button>
            )}
            <p className={styles.hint}>
              {mode === "recover" ? (
                "Esta opção de recuperação usa seu código pessoal."
              ) : (
                <>
                  Seu acesso é protegido por senha. O WhatsApp identifica sua
                  conta; sozinho, ele não dá acesso a reservas.
                </>
              )}
            </p>
            <a className={styles.guestLink} href="/agendar">
              Quero agendar sem entrar
              <ArrowRight size={16} />
            </a>
            <p className={styles.hint}>
              <a href="/privacidade">Como cuidamos dos seus dados</a>
            </p>
          </section>
        ) : !profile.phone ? (
          <GoogleOnboarding onComplete={load} />
        ) : (
          <>
            {hasDraft && (
              <p className={styles.lead}>
                <a href="/agendar">Retomar meu agendamento</a> · Vamos conferir
                a disponibilidade antes de confirmar.
              </p>
            )}
            <div className={styles.welcome}>
              <div>
                <span className={styles.kicker}>MINHA CONTA</span>
                <h1 ref={heading} tabIndex={-1}>
                  Olá, {profile.name.split(" ")[0]}.
                </h1>
              </div>
              <a className={styles.primary} href="/agendar">
                <Plus size={17} />
                Novo agendamento
              </a>
            </div>
            <nav className={styles.tabs} aria-label="Minha Conta">
              {["Meus horários", "Histórico", "Perfil"].map((t) => (
                <button
                  type="button"
                  key={t}
                  className={tab === t ? styles.active : ""}
                  aria-current={tab === t ? "page" : undefined}
                  onClick={() => {
                    setTab(t);
                    setError("");
                    setNotice("");
                  }}
                >
                  {t}
                </button>
              ))}
            </nav>
            {tab === "Meus horários" ? (
              <div className={styles.dashboard}>
                <section>
                  <h2>Próximo agendamento</h2>
                  {future[0] ? (
                    <ClientAppointment
                      a={future[0]}
                      settings={data!.settings}
                      busy={busy}
                      act={(p) =>
                        run(async () => {
                          await api("client/appointment", p);
                          await load();
                          setNotice(
                            p.action === "cancel"
                              ? "Agendamento cancelado."
                              : "Novo horário salvo.",
                          );
                        })
                      }
                    />
                  ) : (
                    <div className={styles.empty}>
                      <CalendarDays size={28} />
                      <h3>Seu próximo corte ainda não está marcado.</h3>
                      <a className={styles.primary} href="/agendar">
                        Escolher horário
                        <ArrowRight size={17} />
                      </a>
                    </div>
                  )}
                  {future.length > 1 && (
                    <section className={styles.others}>
                      <h2>Outros agendamentos</h2>
                      {future.slice(1).map((a) => (
                        <ClientAppointment
                          key={a.id}
                          a={a}
                          settings={data!.settings}
                          busy={busy}
                          act={(p) =>
                            run(async () => {
                              await api("client/appointment", p);
                              await load();
                              setNotice("Alteração salva.");
                            })
                          }
                        />
                      ))}
                    </section>
                  )}
                </section>
                <aside className={styles.aside}>
                  <h2>Seu espaço</h2>
                  <p>
                    Todos os agendamentos feitos com sua conta aparecem aqui.
                  </p>
                  <button
                    className={styles.secondary}
                    onClick={() => setTab("Histórico")}
                  >
                    <Clock size={16} />
                    Ver histórico
                  </button>
                  <ClaimForm
                    busy={busy}
                    onSubmit={(token) =>
                      run(async () => {
                        await api("client/claim", { token });
                        await load();
                        setNotice("Reserva adicionada à sua conta.");
                      })
                    }
                  />
                </aside>
              </div>
            ) : tab === "Histórico" ? (
              <section className={styles.history}>
                <h2>Seus atendimentos</h2>
                {past.length ? (
                  past.slice(0, historyCount).map((a) => (
                    <div className={styles.historyRow} key={a.id}>
                      <div>
                        <strong>
                          {a.services.map((s: Row) => s.name).join(" + ")}
                        </strong>
                        <span>
                          {new Date(a.start_at).toLocaleString("pt-BR", {
                            timeZone: zone,
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <div>
                        <span className={styles.status}>
                          {labels[a.status]}
                        </span>
                        <b>{money(a.total - a.discount)}</b>
                        <a
                          className={styles.secondary}
                          href={`/agendar?services=${encodeURIComponent(a.services.map((s: Row) => s.service_id).join(","))}&professional=${encodeURIComponent(a.professional_id || "ph")}`}
                        >
                          Agendar novamente
                        </a>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className={styles.empty}>
                    <Clock size={25} />
                    <h3>Nenhum atendimento no histórico ainda.</h3>
                  </div>
                )}
                {past.length > historyCount && (
                  <button
                    className={styles.secondary}
                    onClick={() => setHistoryCount((n) => n + 20)}
                  >
                    Carregar mais
                  </button>
                )}
              </section>
            ) : (
              <>
                <AccountProfile
                  profile={profile}
                  busy={busy}
                  save={(p) =>
                    run(async () => {
                      await api("client/profile", p);
                      await load();
                      setNotice("Perfil atualizado.");
                    })
                  }
                  secure={(p) =>
                    run(async () => {
                      const r = await api("client/security", p);
                      forgetReservationProof();
                      setData(null);
                      if (r.recoveryCode)
                        setRecovery({ code: r.recoveryCode, next: "login" });
                      else {
                        switchMode("login");
                        setNotice("Conta encerrada.");
                      }
                    })
                  }
                  exportData={() =>
                    run(async () => {
                      const result = await api("client/export");
                      download(
                        "fade-meus-dados.json",
                        new Blob([JSON.stringify(result, null, 2)], {
                          type: "application/json",
                        }),
                      );
                    })
                  }
                />
                <ConnectedAccounts audience="client" />
              </>
            )}
          </>
        )}
      </main>
      <footer className={styles.bottom}>
        <a href="/privacidade">Privacidade</a>
        <span>Fade</span>
      </footer>
    </div>
  );
}
function AccountField({
  label,
  name,
  type = "text",
  autoComplete,
  required = true,
  error,
  mask,
  maxLength,
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  required?: boolean;
  error?: string;
  mask?: boolean;
  maxLength?: number;
}) {
  const inputId = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={inputId}>{label}</label>
      <input
        id={inputId}
        name={name}
        type={type}
        autoComplete={autoComplete}
        required={required}
        maxLength={maxLength}
        aria-invalid={!!error}
        aria-describedby={error ? inputId + "-error" : undefined}
        onChange={
          mask
            ? (e) => {
                e.target.value = formatBookingPhone(e.target.value);
              }
            : undefined
        }
      />
      {error && (
        <span className={styles.fieldError} id={inputId + "-error"}>
          {error}
        </span>
      )}
    </div>
  );
}
function ClaimForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (token: string) => Promise<void>;
}) {
  const [error, setError] = useState("");
  return (
    <details className={styles.claim}>
      <summary>Adicionar reserva anterior</summary>
      <p>
        Use o link pessoal daquela reserva. Informar um telefone não vincula
        atendimentos antigos.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            setError("");
            const token = reservationToken(
              String(new FormData(e.currentTarget).get("link") || ""),
              location.origin,
            );
            void onSubmit(token);
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <AccountField label="Link da reserva" name="link" autoComplete="off" />
        {error && (
          <p className={styles.fieldError} role="alert">
            {error}
          </p>
        )}
        <button className={styles.secondary} disabled={busy}>
          Adicionar à Minha Conta
        </button>
      </form>
    </details>
  );
}
function ClientAppointment({
  a,
  settings,
  busy,
  act,
}: {
  a: Row;
  settings: Row;
  busy: boolean;
  act: (p: Row) => Promise<void>;
}) {
  const [edit, setEdit] = useState(false),
    [cancel, setCancel] = useState(false),
    [date, setDate] = useState(dayKey(a.start_at, settings.timezone)),
    [slots, setSlots] = useState<string[]>([]),
    [start, setStart] = useState(""),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const zone = settings.timezone,
    canChange =
      ["pending", "confirmed"].includes(a.status) &&
      a.attendance === "not_started" &&
      Date.parse(a.start_at) - Date.now() >=
        settings.cancellationHours * 3600000;
  useEffect(() => {
    if (!edit) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setStart("");
    fetch(`/api/client/slots?id=${a.id}&date=${date}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        const result = await r.json();
        if (!r.ok) throw Error(result.error);
        setSlots(result.slots);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError("Não foi possível consultar horários. Tente outra data.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [edit, date, a.id]);
  useEffect(() => {
    setEdit(false);
    setCancel(false);
  }, [a.start_at, a.status]);
  return (
    <article className={styles.appointment}>
      <div className={styles.appointmentTop}>
        <span className={styles.status}>{labels[a.status]}</span>
        <span>{settings.professional}</span>
      </div>
      <div className={styles.when}>
        <strong>{clock(a.start_at, zone)}</strong>
        <span>
          {new Date(a.start_at).toLocaleDateString("pt-BR", {
            timeZone: zone,
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </span>
      </div>
      <h3>{a.services.map((s: Row) => s.name).join(" + ")}</h3>
      <div className={styles.appointmentMeta}>
        <span>
          {a.services.reduce((n: number, s: Row) => n + s.duration, 0)} min
        </span>
        <span>
          Valor previsto <b>{money(a.total - a.discount)}</b>
        </span>
      </div>
      {canChange ? (
        <div className={styles.actions}>
          <button
            className={styles.secondary}
            disabled={busy}
            onClick={() => {
              setEdit(!edit);
              setCancel(false);
            }}
          >
            <CalendarDays size={16} />
            Remarcar
          </button>
          <button
            className={styles.textButton}
            disabled={busy}
            onClick={() => {
              setCancel(!cancel);
              setEdit(false);
            }}
          >
            Cancelar
          </button>
        </div>
      ) : (
        <p className={styles.hint}>
          Alterações pelo aplicativo até {settings.cancellationHours} h antes do
          atendimento.
        </p>
      )}
      {cancel && (
        <div
          className={styles.confirm}
          role="group"
          aria-label="Confirmar cancelamento"
        >
          <p>Cancelar este agendamento e liberar o horário?</p>
          <div className={styles.actions}>
            <button
              className={styles.danger}
              disabled={busy}
              onClick={() => void act({ id: a.id, action: "cancel" })}
            >
              Confirmar cancelamento
            </button>
            <button
              className={styles.textButton}
              onClick={() => setCancel(false)}
            >
              Manter horário
            </button>
          </div>
        </div>
      )}
      {edit && (
        <section
          className={styles.reschedule}
          aria-label="Escolher novo horário"
        >
          <label className={styles.field}>
            Nova data
            <input
              type="date"
              aria-label="Nova data"
              min={dayKey(new Date(), zone)}
              max={addDay(dayKey(new Date(), zone), settings.horizon)}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <div
            className={styles.slotPeriods}
            tabIndex={0}
            role="group"
            aria-label="Horários disponíveis para remarcar"
          >
            {loading ? (
              <p role="status">Consultando horários…</p>
            ) : error ? (
              <p className={styles.fieldError} role="alert">
                {error}
              </p>
            ) : slots.length ? (
              slotPeriods(slots, zone).map((group) => (
                <div className={styles.slotGroup} key={group.name}>
                  <h4>{group.name}</h4>
                  <div>
                    {group.slots.map((value) => (
                      <button
                        type="button"
                        key={value}
                        className={`${styles.slot} ${start === value ? styles.selected : ""}`}
                        aria-pressed={start === value}
                        onClick={() => setStart(value)}
                      >
                        {clock(value, zone)}
                        {start === value && <Check size={13} />}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <p>Sem horários nesta data. Escolha outro dia.</p>
            )}
          </div>
          <button
            className={styles.primary}
            disabled={
              !start ||
              start === new Date(a.start_at).toISOString() ||
              loading ||
              !!error ||
              busy
            }
            onClick={() => void act({ id: a.id, action: "reschedule", start })}
          >
            Confirmar novo horário
            <ArrowRight size={16} />
          </button>
        </section>
      )}
    </article>
  );
}
function AccountProfile({
  profile,
  busy,
  save,
  secure,
  exportData,
}: {
  profile: Row;
  busy: boolean;
  save: (p: Row) => Promise<void>;
  secure: (p: Row) => Promise<void>;
  exportData: () => Promise<void>;
}) {
  return (
    <section className={styles.profile}>
      <h2>Seu perfil</h2>
      <form
        key={
          profile.phone + profile.name + profile.email + profile.communication
        }
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void save({
            name: f.get("name"),
            phone: f.get("phone"),
            email: f.get("email"),
            communication: f.get("communication") === "on",
            ...(profile.hasPassword !== false
              ? { password: f.get("password") }
              : {}),
          });
        }}
      >
        <label className={styles.field}>
          Nome
          <input
            name="name"
            defaultValue={profile.name}
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
          />
        </label>
        <label className={styles.field}>
          WhatsApp com DDD
          <input
            type="tel"
            name="phone"
            defaultValue={formatBookingPhone(profile.phone)}
            required
            autoComplete="tel-national"
            onChange={(e) =>
              (e.target.value = formatBookingPhone(e.target.value))
            }
          />
        </label>
        <label className={styles.field}>
          E-mail (opcional)
          <input
            name="email"
            type="email"
            defaultValue={profile.email}
            autoComplete="email"
          />
        </label>
        <label className={styles.check}>
          <input
            name="communication"
            type="checkbox"
            defaultChecked={profile.communication}
          />
          Quero receber novidades e avisos de horários vagos.
        </label>
        {profile.hasPassword !== false && (
          <>
            <Password label="Senha atual" />
            <p className={styles.hint}>
              Confirme sua senha para salvar seus dados de acesso.
            </p>
          </>
        )}
        <button className={styles.primary} disabled={busy}>
          Salvar perfil
        </button>
      </form>
      <details
        className={styles.security}
        hidden={profile.hasPassword === false}
      >
        <summary>Senha e recuperação</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void secure({
              operation: "password",
              password: f.get("password"),
              newPassword: f.get("newPassword"),
            });
          }}
        >
          <Password label="Senha atual" />
          <Password
            label="Nova senha"
            name="newPassword"
            complete="new-password"
          />
          <p className={styles.hint}>
            Use pelo menos 12 caracteres. A alteração encerra as sessões abertas
            e gera um novo código de recuperação.
          </p>
          <button className={styles.secondary} disabled={busy}>
            Alterar senha
          </button>
        </form>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void secure({
              operation: "recovery",
              password: new FormData(e.currentTarget).get("password"),
            });
          }}
        >
          <Password label="Senha atual para gerar código" />
          <button className={styles.secondary} disabled={busy}>
            Gerar novo código de recuperação
          </button>
        </form>
      </details>
      <details className={styles.security}>
        <summary>Seus dados e sua conta</summary>
        <button
          className={styles.secondary}
          disabled={busy}
          onClick={() => void exportData()}
        >
          <Download size={16} />
          Baixar meus dados
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void secure({
              operation: "delete",
              password: new FormData(e.currentTarget).get("password"),
            });
          }}
        >
          <p className={styles.hint}>
            Encerrar remove seu acesso e os dados pessoais da conta. Resolva os
            agendamentos em aberto antes. Registros operacionais e financeiros
            necessários são preservados.
          </p>
          <Password label="Senha para encerrar a conta" />
          <label className={styles.check}>
            <input type="checkbox" required />
            Confirmo que quero encerrar minha conta.
          </label>
          <button className={styles.danger} disabled={busy}>
            Encerrar minha conta
          </button>
        </form>
      </details>
    </section>
  );
}
