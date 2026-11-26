"use client";
import { useEffect, useMemo, useRef, useState } from "react";
export type DayAvailability = { slots: string[]; error?: string; at: number };
export function useBookingAvailability(
  serviceIds: string[],
  days: string[],
  enabled: boolean,
  version: number,
  professionalId = "ph",
) {
  const [entries, setEntries] = useState<Record<string, DayAvailability>>({});
  const cache = useRef(new Map<string, DayAvailability>()),
    lastVersion = useRef(version),
    alive = useRef(true);
  const services = serviceIds.join(","),
    scope = `${professionalId}|${services}`,
    dates = [...new Set(days)].sort().join(",");
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!enabled || !services) return;
    if (lastVersion.current !== version) {
      cache.current.clear();
      setEntries({});
      lastVersion.current = version;
    }
    let active = true;
    const controller = new AbortController();
    const queue = dates.split(",").filter(Boolean);
    const publish = (date: string, value: DayAvailability) => {
      if (active && alive.current)
        setEntries((old) => ({ ...old, [scope + "|" + date]: value }));
    };
    async function worker() {
      while (queue.length && active) {
        const date = queue.shift()!,
          key = scope + "|" + date,
          cached = cache.current.get(key);
        if (cached && Date.now() - cached.at < 30000 && !cached.error) {
          publish(date, cached);
          continue;
        }
        try {
          const r = await fetch(
            `/api/slots?date=${date}&services=${encodeURIComponent(services)}&professional=${encodeURIComponent(professionalId)}`,
            { cache: "no-store", signal: controller.signal },
          );
          const data = await r.json();
          if (!r.ok)
            throw new Error(
              data.error || "Não foi possível consultar os horários.",
            );
          const value = { slots: data.slots as string[], at: Date.now() };
          cache.current.set(key, value);
          publish(date, value);
        } catch (e) {
          publish(date, {
            slots: [],
            at: Date.now(),
            error:
              e instanceof TypeError
                ? "Sem conexão. Verifique sua internet."
                : (e as Error).message,
          });
        }
      }
    }
    void Promise.all(Array.from({ length: 4 }, () => worker()));
    return () => {
      active = false;
      controller.abort();
    };
  }, [services, scope, dates, enabled, version, professionalId]);
  return useMemo(
    () =>
      Object.fromEntries(
        Object.entries(entries)
          .filter(([key]) => key.startsWith(scope + "|"))
          .map(([key, value]) => [key.slice(scope.length + 1), value]),
      ),
    [entries, scope],
  );
}
