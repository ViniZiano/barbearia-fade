"use client";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { api } from "./shared";
import styles from "./auth.module.css";
export function GoogleIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.17 7.09-10.32 7.09-17.65Z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59A14.42 14.42 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.75 23.75 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.97-6.19Z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"
      />
    </svg>
  );
}
export function GoogleButton({
  audience,
  enabled,
  label = "Continuar com Google",
}: {
  audience: "admin" | "client";
  enabled?: boolean;
  label?: string;
}) {
  const [available, setAvailable] = useState(enabled ?? false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    if (enabled === undefined)
      void api("auth/config")
        .then((c) => setAvailable(c.googleEnabled))
        .catch(() => setAvailable(false));
  }, [enabled]);
  return (
    <div className={styles.googleArea}>
      <button
        type="button"
        className={styles.googleButton}
        disabled={!available || busy}
        aria-busy={busy}
        onClick={async () => {
          if (lock.current) return;
          lock.current = true;
          setBusy(true);
          setError("");
          try {
            const r = await api("auth/google/start", {
              audience,
              operation: "login",
            });
            location.assign(r.url);
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
            lock.current = false;
          }
        }}
      >
        {busy ? (
          <LoaderCircle size={20} className="spin" aria-hidden="true" />
        ) : (
          <GoogleIcon />
        )}
        <span>{busy ? "Conectando…" : label}</span>
      </button>
      {!available && (
        <p className={styles.googleNote}>
          O acesso com Google ainda não está disponível neste ambiente.
        </p>
      )}
      {error && (
        <p className={styles.inlineError} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
export const googleErrors: Record<string, string> = {
  not_authorized:
    "Esta conta Google não está autorizada para o painel. Entre com sua senha e faça o vínculo nas configurações.",
  link_required:
    "Entre com sua senha e vincule o Google à sua conta existente.",
  cancelled: "O acesso com Google foi cancelado. Você pode tentar novamente.",
  failed: "Não foi possível concluir o acesso com Google. Tente novamente.",
};
