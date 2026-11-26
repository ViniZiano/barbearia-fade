"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./shared";
import type { Row } from "@/lib/types";
export type NotificationPage = {
  items: Row[];
  unread: number;
  asOf: string;
  nextCursor: string | null;
  upcomingMinutes: number;
  timezone: string;
};
export function useNotifications() {
  const [data, setData] = useState<NotificationPage | null>(null),
    [loading, setLoading] = useState(true),
    [moreBusy, setMoreBusy] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [archived, setArchived] = useState(false);
  const dataRef = useRef(data),
    view = useRef(archived),
    count = useRef(20),
    controller = useRef<AbortController | null>(null),
    generation = useRef(0),
    mutation = useRef(false);
  dataRef.current = data;
  view.current = archived;
  const refresh = useCallback(async (force = false) => {
    if (controller.current && !force) return;
    controller.current?.abort();
    const own = new AbortController(),
      version = ++generation.current;
    controller.current = own;
    try {
      const read = async (cursor?: string) => {
        const r = await fetch(
          `/api/notifications?archived=${view.current}${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`,
          {
            cache: "no-store",
            signal: AbortSignal.any([own.signal, AbortSignal.timeout(15000)]),
          },
        );
        const value = await r.json();
        if (!r.ok)
          throw Error(
            value.error || "Não foi possível buscar as notificações.",
          );
        return value as NotificationPage;
      };
      let next = await read();
      const firstAsOf = next.asOf;
      const items = [...next.items];
      while (items.length < count.current && next.nextCursor) {
        next = { ...next, ...(await read(next.nextCursor)) };
        items.push(...next.items);
      }
      if (version === generation.current) {
        setData({ ...next, asOf: firstAsOf, items });
        setError("");
      }
    } catch (e) {
      if (!own.signal.aborted && version === generation.current)
        setError(
          (e as Error).name === "TimeoutError"
            ? "A consulta demorou mais que o esperado. Tente atualizar."
            : e instanceof TypeError
              ? "Sem conexão. Não foi possível atualizar as notificações."
              : (e as Error).message,
        );
    } finally {
      if (version === generation.current) {
        controller.current = null;
        setLoading(false);
      }
    }
  }, []);
  useEffect(() => {
    count.current = 20;
    setData(null);
    setLoading(true);
    void refresh(true);
  }, [archived, refresh]);
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === "visible" && !mutation.current)
        void refresh();
    };
    const timer = setInterval(sync, 20000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    window.addEventListener("online", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener("online", sync);
      controller.current?.abort();
      generation.current++;
    };
  }, [refresh]);
  const more = async () => {
    if (moreBusy || loading || controller.current) return;
    setMoreBusy(true);
    count.current = (dataRef.current?.items.length || 20) + 20;
    try {
      await refresh(true);
    } finally {
      setMoreBusy(false);
    }
  };
  const mutate = async (input: Row) => {
    if (mutation.current) throw Error("Aguarde a operação em andamento.");
    mutation.current = true;
    setBusy(true);
    setError("");
    controller.current?.abort();
    generation.current++;
    controller.current = null;
    try {
      const result = await api("notifications", input);
      await refresh(true);
      return result;
    } catch (e) {
      setError((e as Error).message);
      await refresh(true);
      throw e;
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  };
  return {
    data,
    loading,
    moreBusy,
    busy,
    error,
    archived,
    setArchived,
    refresh,
    more,
    mutate,
  };
}
export type NotificationController = ReturnType<typeof useNotifications>;
