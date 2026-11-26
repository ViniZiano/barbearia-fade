"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { X, Scissors, WifiOff, LoaderCircle } from "lucide-react";
import { clock } from "@/lib/time";
import { BrandLogo } from "./brand-mark";
export async function api(path: string, body?: unknown) {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new Error(
      "Sem conexão. A operação não foi confirmada. Verifique a internet e tente novamente.",
    );
  }
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error("Não foi possível confirmar a operação. Tente novamente.");
  }
  if (!res.ok) throw new Error(data.error || "Não foi possível concluir.");
  return data;
}
export function Brand({
  light = false,
}: {
  light?: boolean;
  publicBrand?: boolean;
}) {
  return (
    <div
      className={`brand fade-brand ${light ? "light" : ""}`}
      role="img"
      aria-label="Fade"
    >
      <span className="brand-lockup">
        <BrandLogo />
      </span>
    </div>
  );
}
export function Connection() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return offline ? (
    <div className="offline" role="alert">
      <WifiOff size={16} /> Sem conexão. Agenda e pagamentos exigem confirmação
      do servidor.
    </div>
  ) : null;
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={22} /> Carregando seu espaço…
    </div>
  );
}
export function Empty({
  title = "Nada por aqui ainda.",
  text = "Os registros aparecerão aqui quando forem adicionados.",
}: {
  title?: string;
  text?: string;
}) {
  return (
    <div className="empty">
      <Scissors size={27} strokeWidth={1} />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  contextual = false,
  docked = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  contextual?: boolean;
  docked?: boolean;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const dirty = useRef(false);
  const [discard, setDiscard] = useState(false);
  const requestClose = useCallback(() => {
    if (dirty.current && dialogRef.current?.querySelector("form")) {
      setDiscard(true);
      return;
    }
    onClose();
  }, [onClose]);
  useEffect(() => {
    dirty.current = false;
    setDiscard(false);
    if (!docked) dialogRef.current?.focus();
  }, [title, docked]);
  useEffect(() => {
    if (docked) {
      const key = (event: KeyboardEvent) => {
        if (event.key === "Escape") requestClose();
      };
      document.addEventListener("keydown", key);
      return () => document.removeEventListener("keydown", key);
    }
    const before = document.activeElement as HTMLElement;
    const el = dialogRef.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
      if (e.key === "Tab" && el) {
        const nodes = Array.from(
          el.querySelectorAll<HTMLElement>(
            "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary",
          ),
        ).filter((node) => node.getClientRects().length > 0);
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (!nodes.length) {
          e.preventDefault();
          el.focus();
        } else if (
          e.shiftKey &&
          (document.activeElement === first || document.activeElement === el)
        ) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", key);
      before?.focus();
    };
  }, [requestClose, docked]);
  return (
    <div
      className={`overlay ${contextual ? "context-overlay" : ""} ${docked ? "docked-overlay" : ""}`}
      onMouseDown={(e) => {
        if (!docked && e.target === e.currentTarget) requestClose();
      }}
    >
      <section
        ref={dialogRef}
        className={`modal ${contextual ? "context-panel" : ""} ${docked ? "docked-panel" : ""}`}
        role={docked ? "region" : "dialog"}
        aria-modal={docked ? undefined : true}
        aria-label={title}
        tabIndex={-1}
        onClickCapture={(event) => {
          const button = (event.target as Element).closest<HTMLButtonElement>(
            "button",
          );
          if (
            button?.closest("form") &&
            button.type === "button" &&
            !button.classList.contains("privacy-toggle")
          )
            dirty.current = true;
        }}
        onChangeCapture={(event) => {
          if ((event.target as HTMLElement).closest("form"))
            dirty.current = true;
        }}
      >
        <header>
          <h2>{title}</h2>
          <button
            className="icon-btn"
            aria-label="Fechar"
            onClick={requestClose}
          >
            <X size={21} />
          </button>
        </header>
        {discard && (
          <div
            className="discard-prompt"
            role="group"
            aria-label="Alterações não salvas"
          >
            <b>Descartar alterações?</b>
            <p>O que você preencheu ainda não foi salvo.</p>
            <button className="btn" onClick={() => setDiscard(false)}>
              Continuar editando
            </button>
            <button className="btn danger" onClick={onClose}>
              Descartar alterações
            </button>
          </div>
        )}
        {children}
      </section>
    </div>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Time({ value, zone }: { value: string; zone?: string }) {
  return <>{clock(value, zone)}</>;
}
export const initials = (name: string) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((v) => v[0])
    .join("");
export function csvDownload(name: string, rows: unknown[][]) {
  const safe = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  const blob = new Blob(
    ["\uFEFF" + rows.map((row) => row.map(safe).join(";")).join("\r\n")],
    { type: "text/csv;charset=utf-8" },
  );
  download(name, blob);
}
export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
