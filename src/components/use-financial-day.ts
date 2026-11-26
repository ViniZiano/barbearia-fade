"use client";
import { useEffect, useState } from "react";
import { financialDay, FINANCIAL_TIMEZONE } from "@/lib/financial-ledger";
import { addDay, localDate } from "@/lib/time";

export function useFinancialDay(zone = FINANCIAL_TIMEZONE) {
  const [today, setToday] = useState(() => financialDay(new Date(), zone));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timer);
      const now = new Date();
      const day = financialDay(now, zone);
      setToday(day);
      const midnight = localDate(addDay(day, 1), 0, zone).getTime();
      timer = setTimeout(sync, Math.max(1, midnight - now.getTime() + 20));
    };
    const visible = () => {
      if (document.visibilityState === "visible") sync();
    };
    sync();
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", sync);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("focus", sync);
    };
  }, [zone]);
  return today;
}
