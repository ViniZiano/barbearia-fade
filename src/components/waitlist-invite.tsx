"use client";
import { useEffect, useState } from "react";
import { CalendarCheck, ArrowRight, Clock } from "lucide-react";
import { api, Brand, Loading } from "./shared";
import type { Row } from "@/lib/types";
export function WaitlistInvite({ token }: { token: string }) {
  const [data, setData] = useState<Row | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    api(`offer?token=${encodeURIComponent(token)}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [token]);
  return (
    <main className="invite-page">
      <a href="/agendar">
        <Brand publicBrand />
      </a>
      <section className="invite-card">
        <span className="growth-icon">
          <CalendarCheck size={27} />
        </span>
        <span className="eyebrow">SUA LISTA DE ESPERA</span>
        <h1>Um horário para você.</h1>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {data ? (
          <>
            <p>
              Olá, {data.name.split(" ")[0]}. Encontramos uma vaga para o seu
              próximo cuidado.
            </p>
            <div className="invite-slot">
              <b>{data.service}</b>
              <span>
                {new Date(data.start).toLocaleString("pt-BR", {
                  timeZone: data.timezone,
                  dateStyle: "long",
                  timeStyle: "short",
                })}
              </span>
              <small>Com {data.professional}</small>
            </div>
            <p className="footnote">
              <Clock size={14} /> Convite válido até{" "}
              {new Date(data.expires).toLocaleTimeString("pt-BR", {
                timeZone: data.timezone,
                hour: "2-digit",
                minute: "2-digit",
              })}
              . A vaga será conferida ao aceitar.
            </p>
            <button
              className="btn primary wide"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  const r = await api("offer", { token });
                  location.assign(`/reserva/${r.token}`);
                } catch (e) {
                  setError((e as Error).message);
                  setBusy(false);
                }
              }}
            >
              {busy ? "Conferindo a vaga…" : "Quero esse horário"}
              <ArrowRight size={17} />
            </button>
          </>
        ) : (
          !error && <Loading />
        )}
        <a className="text-link" href="/agendar">
          Ver outros horários
        </a>
      </section>
    </main>
  );
}
