"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
} from "lucide-react";
import { api } from "./shared";
import { AuthLayout } from "./auth-layout";
import { GoogleButton, googleErrors } from "./google-button";
import styles from "./auth.module.css";
export function Login({
  demo,
  googleEnabled,
  audience = "admin",
  embedded = false,
}: {
  demo: boolean;
  googleEnabled?: boolean;
  audience?: "admin" | "client";
  embedded?: boolean;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [show, setShow] = useState(false),
    [errors, setErrors] = useState<Record<string, string>>({});
  const lock = useRef(false),
    alert = useRef<HTMLParagraphElement>(null),
    form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const message = googleErrors[q.get("auth_error") || ""];
    if (message) setError(message);
  }, []);
  async function login(body: unknown) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await api(audience === "admin" ? "login" : "client/login", body);
      location.assign(audience === "admin" ? "/admin" : "/cliente");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      lock.current = false;
      requestAnimationFrame(() => alert.current?.focus());
    }
  }
  return (
    <AuthLayout bare={embedded} audience={audience}>
      <header className={styles.formHeading}>
        <span className={styles.eyebrow}>
          {audience === "admin" ? "SEU ESPAÇO DE TRABALHO" : "SUA CONTA FADE"}
        </span>
        <h1>Boas-vindas.</h1>
        <p>Entre na sua conta para continuar.</p>
      </header>
      <form
        ref={form}
        noValidate
        aria-busy={busy}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget),
            email = String(f.get("email") || "").trim(),
            password = String(f.get("password") || "");
          const next: Record<string, string> = {};
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
            next.email = "Informe um e-mail válido.";
          if (!password) next.password = "Informe sua senha.";
          setErrors(next);
          if (Object.keys(next).length) {
            form.current
              ?.querySelector<HTMLInputElement>(
                `[name="${Object.keys(next)[0]}"]`,
              )
              ?.focus();
            return;
          }
          void login({
            email,
            password,
          });
        }}
        className={styles.authForm}
      >
        <div className={styles.field}>
          <label htmlFor="ph-email">E-mail</label>
          <div className={styles.inputWrap}>
            <Mail size={18} aria-hidden="true" />
            <input
              id="ph-email"
              name="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="voce@exemplo.com"
              required
              maxLength={254}
              disabled={busy}
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? "ph-email-error" : undefined}
            />
          </div>
          {errors.email && (
            <span id="ph-email-error" className={styles.fieldError}>
              {errors.email}
            </span>
          )}
        </div>
        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label htmlFor="ph-password">Senha</label>
            <a
              href={
                audience === "admin"
                  ? "/admin/recuperar"
                  : "/cliente/recuperar-email"
              }
            >
              Esqueceu sua senha?
            </a>
          </div>
          <div className={styles.inputWrap}>
            <LockKeyhole size={18} aria-hidden="true" />
            <input
              id="ph-password"
              name="password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Sua senha"
              required
              maxLength={200}
              disabled={busy}
              aria-invalid={!!errors.password}
              aria-describedby={
                errors.password ? "ph-password-error" : undefined
              }
            />
            <button
              type="button"
              className={styles.visibility}
              aria-label={show ? "Ocultar senha" : "Mostrar senha"}
              aria-pressed={show}
              aria-controls="ph-password"
              onClick={() => setShow((v) => !v)}
            >
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {errors.password && (
            <span id="ph-password-error" className={styles.fieldError}>
              {errors.password}
            </span>
          )}
        </div>
        {error && (
          <p
            ref={alert}
            tabIndex={-1}
            className={`${styles.inlineError} error`}
            role="alert"
          >
            {error}
          </p>
        )}
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? (
            <>
              <LoaderCircle size={18} className="spin" aria-hidden="true" />
              Entrando…
            </>
          ) : (
            <>
              {audience === "admin"
                ? "Acessar meu painel"
                : "Entrar na Minha Conta"}
              <ArrowRight size={18} aria-hidden="true" />
            </>
          )}
        </button>
      </form>
      {audience === "admin" && (
        <p className={styles.protected}>
          <LockKeyhole size={13} aria-hidden="true" />
          Acesso exclusivo para contas autorizadas
        </p>
      )}
      <div className={styles.divider}>
        <span>ou</span>
      </div>
      <GoogleButton audience={audience} enabled={googleEnabled} />
      {!embedded && (
        <p className={styles.clientAccess}>
          <span>É cliente?</span> <a href="/cliente/cadastro">Criar conta</a>
          <span aria-hidden="true">·</span> <a href="/cliente">Entrar</a>
        </p>
      )}
      {demo && audience === "admin" && (
        <div className={styles.demo}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void login({ demo: true })}
          >
            Explorar demonstração
            <ArrowRight size={15} aria-hidden="true" />
          </button>
          <p>Ambiente separado, com dados fictícios.</p>
        </div>
      )}
    </AuthLayout>
  );
}
