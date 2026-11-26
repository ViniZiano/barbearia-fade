"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { AuthLayout } from "./auth-layout";
import { GoogleButton } from "./google-button";
import { api } from "./shared";
import { clientSignupSchema } from "@/lib/client-schemas";
import { formatBookingPhone } from "@/lib/public-booking-model";
import styles from "./auth.module.css";

export function ClientSignup({
  enabled,
  embedded = false,
  googleEnabled,
}: {
  enabled: boolean;
  embedded?: boolean;
  googleEnabled?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [visible, setVisible] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState(""),
    [sent, setSent] = useState(false);
  const [proof, setProof] = useState(""),
    [claim, setClaim] = useState(false);
  const lock = useRef(false),
    form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    let active = true;
    try {
      const saved = JSON.parse(
        sessionStorage.getItem("ph-confirmation") || "null",
      );
      if (saved?.token)
        void api(`reservation?token=${encodeURIComponent(saved.token)}`)
          .then((r) => {
            if (!active) return;
            setProof(saved.token);
            for (const name of ["name", "phone", "email"]) {
              const input = form.current?.elements.namedItem(
                name,
              ) as HTMLInputElement | null;
              if (input && !input.value)
                input.value =
                  name === "phone"
                    ? formatBookingPhone(r.customer?.phone || "")
                    : r.customer?.[name] || "";
            }
          })
          .catch(() => {});
    } catch {}
    return () => {
      active = false;
    };
  }, []);
  return (
    <AuthLayout audience="client" bare={embedded}>
      <div className={styles.formHeading}>
        <h1>{sent ? "Confira seu e-mail" : "Crie sua conta"}</h1>
        <p>
          {sent
            ? "Abra o link de confirmação para concluir o cadastro. Ele vale por 30 minutos. Confira também a caixa de spam."
            : "Agende seus cortes e acompanhe seus horários."}
        </p>
      </div>
      {sent ? (
        <>
          <p role="status">
            Se os dados já pertencerem a uma conta, entre ou recupere seu
            acesso. Nenhuma reserva foi criada.
          </p>
          <button className={styles.primary} onClick={() => setSent(false)}>
            Tentar novamente
          </button>
        </>
      ) : (
        <>
          {!enabled && (
            <p
              role="status"
              className={`${styles.notice} ${styles.signupNotice}`}
            >
              O cadastro por e-mail aguarda a configuração do envio de
              confirmação.
            </p>
          )}
          <form
            className={styles.authForm}
            ref={form}
            noValidate
            aria-busy={busy}
            onSubmit={async (e) => {
              e.preventDefault();
              if (lock.current) return;
              const values = Object.fromEntries(new FormData(e.currentTarget));
              const parsed = clientSignupSchema.safeParse({
                ...values,
                ...(proof && claim ? { claimToken: proof } : {}),
              });
              if (!parsed.success) {
                const next: Record<string, string> = {};
                for (const i of parsed.error.issues)
                  next[String(i.path[0])] ||= i.message;
                setErrors(next);
                form.current
                  ?.querySelector<HTMLInputElement>(
                    `[name="${Object.keys(next)[0]}"]`,
                  )
                  ?.focus();
                return;
              }
              lock.current = true;
              setBusy(true);
              setErrors({});
              setError("");
              try {
                await api("client/register", parsed.data);
                setSent(true);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                lock.current = false;
                setBusy(false);
              }
            }}
          >
            {(
              [
                ["name", "Nome", "text", "name"],
                ["email", "E-mail", "email", "email"],
                ["phone", "WhatsApp com DDD", "tel", "tel-national"],
                [
                  "password",
                  "Senha",
                  visible ? "text" : "password",
                  "new-password",
                ],
              ] as const
            ).map(([name, label, type, complete]) => (
              <div className={styles.field} key={name}>
                <label htmlFor={`signup-${name}`}>{label}</label>
                <div className={styles.inputWrap}>
                  <input
                    id={`signup-${name}`}
                    name={name}
                    type={type}
                    autoComplete={complete}
                    required
                    maxLength={
                      name === "password" ? 128 : name === "email" ? 254 : 100
                    }
                    aria-invalid={!!errors[name]}
                    aria-describedby={
                      errors[name]
                        ? `error-${name}`
                        : name === "password"
                          ? "password-hint"
                          : undefined
                    }
                    onChange={
                      name === "phone"
                        ? (e) => {
                            e.target.value = formatBookingPhone(e.target.value);
                          }
                        : undefined
                    }
                  />
                  {name === "password" && (
                    <button
                      className={styles.visibility}
                      type="button"
                      aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
                      aria-pressed={visible}
                      onClick={() => setVisible(!visible)}
                    >
                      {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  )}
                </div>
                {errors[name] && (
                  <p
                    className={styles.fieldError}
                    id={`error-${name}`}
                    role="alert"
                  >
                    {errors[name]}
                  </p>
                )}
              </div>
            ))}
            <p className={styles.signupHint} id="password-hint">
              Use pelo menos 12 caracteres. Pode ser uma frase.
            </p>
            {proof && (
              <label className={styles.signupHint}>
                <input
                  type="checkbox"
                  checked={claim}
                  onChange={(e) => setClaim(e.target.checked)}
                />{" "}
                Adicionar a reserva feita agora à minha conta.
              </label>
            )}
            <div
              style={{ position: "absolute", left: "-10000px" }}
              aria-hidden="true"
            >
              <label>
                Site
                <input name="website" tabIndex={-1} autoComplete="off" />
              </label>
            </div>
            {error && (
              <p role="alert" className={styles.inlineError}>
                {error}
              </p>
            )}
            <button className={styles.primary} disabled={busy || !enabled}>
              {busy ? <LoaderCircle size={18} className="spin" /> : null}
              {busy ? "Enviando…" : "Criar minha conta"}
              <ArrowRight size={18} />
            </button>
          </form>
          <div className={styles.divider}>
            <span>ou</span>
          </div>
          <GoogleButton audience="client" enabled={googleEnabled} />
        </>
      )}
      {!embedded && (
        <p className={styles.protected}>
          Já tem conta? <a href="/cliente">Entrar</a>
        </p>
      )}
    </AuthLayout>
  );
}

export function VerifyClientSignup() {
  const [token, setToken] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const captured = useRef(false),
    lock = useRef(false);
  useEffect(() => {
    if (captured.current) return;
    captured.current = true;
    setToken(new URLSearchParams(location.search).get("token") || "");
    history.replaceState(null, "", "/cliente/verificar");
  }, []);
  return (
    <AuthLayout audience="client">
      <div className={styles.formHeading}>
        <h1>Confirme seu e-mail</h1>
        <p>Conclua o cadastro para acessar sua conta.</p>
      </div>
      <form
        className={styles.authForm}
        onSubmit={async (e) => {
          e.preventDefault();
          if (lock.current) return;
          lock.current = true;
          setBusy(true);
          setError("");
          try {
            await api("client/verify", { token });
            location.replace("/cliente");
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
            lock.current = false;
          }
        }}
      >
        {error && (
          <p role="alert" className={styles.inlineError}>
            {error}
          </p>
        )}
        {!token && (
          <p role="status">Abra o link recebido por e-mail para continuar.</p>
        )}
        <button className={styles.primary} disabled={busy || !token}>
          {busy ? "Confirmando…" : "Confirmar e acessar minha conta"}
        </button>
      </form>
      <p className={styles.protected}>
        <a href="/cliente/cadastro">Voltar ao cadastro</a>
      </p>
    </AuthLayout>
  );
}
