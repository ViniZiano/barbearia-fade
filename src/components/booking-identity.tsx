"use client";
import { useState } from "react";
import { api } from "./shared";
import type { Row } from "@/lib/types";
import { formatBookingPhone } from "@/lib/public-booking-model";
import styles from "./booking-identity.module.css";
export function BookingIdentity({
  account,
  onAccount,
  onSignup,
}: {
  account: Row | null;
  onAccount: (account: Row) => void;
  onSignup: () => void;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return account ? (
    <div className={styles.signed}>
      Agendando com sua conta, {account.name.split(" ")[0]}.
      <a href="/cliente">Minha Conta</a>
    </div>
  ) : (
    <details className={styles.prompt}>
      <summary>Já tem conta? Entre para preencher seus dados.</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          const f = new FormData(e.currentTarget);
          try {
            const result = await api("client/login", {
              phone: f.get("phone"),
              password: f.get("password"),
            });
            onAccount(result.account);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          WhatsApp da conta
          <input
            name="phone"
            type="tel"
            autoComplete="username"
            required
            onChange={(e) =>
              (e.target.value = formatBookingPhone(e.target.value))
            }
          />
        </label>
        <label>
          Senha da conta
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>
          {busy ? "Entrando…" : "Entrar e preencher"}
        </button>
        <a href="/cliente/recuperar">Esqueci minha senha</a>
      </form>
      <p>
        Você também pode continuar como visitante e criar sua conta depois de
        reservar.
      </p>
      <button type="button" onClick={onSignup}>
        Criar conta e manter este horário
      </button>
    </details>
  );
}
