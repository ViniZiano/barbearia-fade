"use client";
import { useState } from "react";
import { api } from "./shared";
import { formatBookingPhone } from "@/lib/public-booking-model";
import styles from "./client-account.module.css";
export function GoogleOnboarding({
  onComplete,
}: {
  onComplete: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <section>
      <h1>Só falta seu WhatsApp.</h1>
      <p className={styles.lead}>
        Precisamos dele para identificar seus agendamentos.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            await api("auth/client/complete", {
              phone: new FormData(e.currentTarget).get("phone"),
            });
            await onComplete();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className={styles.field}>
          WhatsApp com DDD
          <input
            name="phone"
            type="tel"
            autoComplete="tel-national"
            required
            onChange={(e) => {
              e.currentTarget.value = formatBookingPhone(e.currentTarget.value);
            }}
          />
        </label>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button className={styles.primary} disabled={busy}>
          {busy ? "Salvando…" : "Continuar para Minha Conta"}
        </button>
      </form>
    </section>
  );
}
