"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  LoaderCircle,
} from "lucide-react";
import { AuthLayout } from "./auth-layout";
import { api } from "./shared";
import styles from "./auth.module.css";
export function PasswordRecovery({
  audience,
  reset = false,
  enabled = false,
}: {
  audience: "admin" | "client";
  reset?: boolean;
  enabled?: boolean;
}) {
  const captured = useRef(false);
  const successHeading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [done, setDone] = useState(false),
    [recoveryCode, setRecoveryCode] = useState(""),
    [show, setShow] = useState(false),
    [token, setToken] = useState(""),
    [ready, setReady] = useState(false);
  const login = audience === "admin" ? "/admin/login" : "/cliente";
  useEffect(() => {
    if (reset && !captured.current) {
      captured.current = true;
      setToken(new URLSearchParams(location.search).get("token") || "");
      history.replaceState(null, "", location.pathname);
      setReady(true);
    }
  }, [reset]);
  useEffect(() => {
    if (done) successHeading.current?.focus();
  }, [done]);
  return (
    <AuthLayout>
      <a href={login} className={styles.back}>
        <ArrowLeft size={16} />
        Voltar para entrar
      </a>
      <header className={styles.formHeading}>
        <span className={styles.eyebrow}>FADE</span>
        <h1 ref={successHeading} tabIndex={done ? -1 : undefined}>
          {done
            ? "Senha atualizada."
            : reset
              ? "Crie uma nova senha."
              : "Recupere seu acesso."}
        </h1>
        <p>
          {done
            ? "Entre novamente com sua nova senha."
            : reset
              ? "Use uma senha com pelo menos 12 caracteres."
              : "Informe o e-mail associado à sua conta."}
        </p>
      </header>
      {done ? (
        <div className={styles.resetSuccess}>
          <CheckCircle2 size={32} aria-hidden="true" />
          {recoveryCode && (
            <div className={styles.configNote}>
              <p>Guarde seu novo código pessoal de recuperação.</p>
              <label htmlFor="reset-recovery-code">Código de recuperação</label>
              <div className={styles.inputWrap}>
                <input
                  id="reset-recovery-code"
                  value={recoveryCode}
                  readOnly
                  autoComplete="off"
                />
              </div>
            </div>
          )}
          <a className={styles.primary} href={login}>
            Ir para entrar
            <ArrowRight size={18} />
          </a>
        </div>
      ) : (
        <form
          className={styles.authForm}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setError("");
            setNotice("");
            const f = new FormData(e.currentTarget);
            if (reset && f.get("password") !== f.get("confirmation")) {
              setError("As senhas precisam ser iguais.");
              return;
            }
            setBusy(true);
            try {
              if (reset) {
                const result = await api("auth/password/reset", {
                  audience,
                  token,
                  password: f.get("password"),
                });
                setRecoveryCode(result.recoveryCode || "");
                setDone(true);
              } else {
                const r = await api("auth/password/request", {
                  audience,
                  email: f.get("email"),
                });
                setNotice(r.message);
              }
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {reset ? (
            <>
              <div className={styles.field}>
                <label htmlFor="new-password">Nova senha</label>
                <div className={styles.inputWrap}>
                  <input
                    id="new-password"
                    name="password"
                    type={show ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                  />
                  <button
                    className={styles.visibility}
                    type="button"
                    aria-label={show ? "Ocultar senha" : "Mostrar senha"}
                    onClick={() => setShow((v) => !v)}
                  >
                    {show ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              <div className={styles.field}>
                <label htmlFor="confirm-password">Confirme a nova senha</label>
                <div className={styles.inputWrap}>
                  <input
                    id="confirm-password"
                    name="confirmation"
                    type={show ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                  />
                </div>
              </div>
            </>
          ) : (
            <div className={styles.field}>
              <label htmlFor="recover-email">E-mail</label>
              <div className={styles.inputWrap}>
                <input
                  id="recover-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                />
              </div>
            </div>
          )}
          {!reset && !enabled && (
            <p className={styles.configNote}>
              A recuperação por e-mail ainda não está configurada. Entre em
              contato com o responsável pela barbearia.
              {audience === "client" && (
                <>
                  {" "}
                  Você também pode{" "}
                  <a href="/cliente/recuperar">usar seu código pessoal</a>.
                </>
              )}
            </p>
          )}
          {error && (
            <p className={styles.inlineError} role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          )}
          {reset && ready && !token && (
            <p className={styles.inlineError} role="alert">
              Este link está incompleto.{" "}
              <a
                href={
                  audience === "admin"
                    ? "/admin/recuperar"
                    : "/cliente/recuperar-email"
                }
              >
                Solicite um novo link de recuperação.
              </a>
            </p>
          )}
          <button
            className={styles.primary}
            disabled={busy || (!reset && !enabled) || (reset && !token)}
          >
            {busy ? (
              <LoaderCircle size={18} className="spin" aria-hidden="true" />
            ) : null}
            {busy
              ? "Aguarde…"
              : reset
                ? "Salvar nova senha"
                : "Enviar instruções"}
            {!busy && <ArrowRight size={18} aria-hidden="true" />}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
