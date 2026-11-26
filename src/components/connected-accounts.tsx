"use client";
import { useEffect, useState } from "react";
import { api } from "./shared";
import { GoogleIcon } from "./google-button";
import styles from "./auth.module.css";
export function ConnectedAccounts({
  audience,
}: {
  audience: "admin" | "client";
}) {
  const [status, setStatus] = useState<{
      googleEnabled: boolean;
      linked: boolean;
      email: string | null;
      hasPassword: boolean;
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [code, setCode] = useState("");
  useEffect(() => {
    let alive = true;
    void api("auth/google/status?audience=" + audience)
      .then((r) => {
        if (alive) setStatus(r);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [audience]);
  return (
    <section
      className={`panel ${styles.connections}`}
      aria-label="Contas conectadas"
    >
      <h2>Contas conectadas</h2>
      {status?.linked ? (
        <p>
          Google vinculado: <strong>{status.email}</strong>
        </p>
      ) : (
        <>
          <p>
            {status?.googleEnabled
              ? "Vincule sua conta Google para entrar com mais praticidade. Confirme sua senha atual para autorizar."
              : "A integração Google está pendente de configuração neste ambiente. Seu acesso por senha continua disponível."}
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              setBusy(true);
              setError("");
              try {
                const r = await api("auth/google/start", {
                  audience,
                  operation: "link",
                  password: new FormData(e.currentTarget).get("password"),
                });
                location.assign(r.url);
              } catch (e) {
                setError((e as Error).message);
                setBusy(false);
              }
            }}
          >
            <label htmlFor={"google-password-" + audience}>
              Senha atual para vincular Google
            </label>
            <input
              id={"google-password-" + audience}
              name="password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={200}
              disabled={!status?.googleEnabled || busy}
            />
            <button className="btn" disabled={!status?.googleEnabled || busy}>
              <GoogleIcon />
              {busy ? "Conectando…" : "Vincular conta Google"}
            </button>
          </form>
        </>
      )}
      {status?.hasPassword === false && !code && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            setError("");
            try {
              const r = await api("auth/client/password", {
                password: new FormData(e.currentTarget).get("password"),
              });
              setCode(r.recoveryCode);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>
            Você entrou com Google. Também pode cadastrar uma senha para usar o
            acesso por e-mail ou WhatsApp.
          </p>
          <label htmlFor="google-new-password">Criar senha de acesso</label>
          <input
            id="google-new-password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
          />
          <button className="btn" disabled={busy}>
            Cadastrar senha
          </button>
        </form>
      )}
      {code && (
        <div>
          <p>
            Guarde seu novo código pessoal de recuperação antes de continuar.
          </p>
          <label htmlFor="google-recovery-code">Código de recuperação</label>
          <input id="google-recovery-code" value={code} readOnly />
          <button className="btn primary" onClick={() => location.reload()}>
            Já guardei meu código
          </button>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
