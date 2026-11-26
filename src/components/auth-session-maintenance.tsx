"use client";
import { useEffect } from "react";
export function AuthSessionMaintenance() {
  useEffect(() => {
    let last = Date.now(),
      busy = false;
    const renew = async () => {
      if (
        document.visibilityState !== "visible" ||
        busy ||
        Date.now() - last < 15 * 60 * 1000
      )
        return;
      busy = true;
      last = Date.now();
      try {
        await fetch("/api/auth/session/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
          credentials: "same-origin",
          cache: "no-store",
        });
      } catch {
        /* Existing expiry remains in force when offline. */
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => void renew(), 60 * 1000);
    document.addEventListener("visibilitychange", renew);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", renew);
    };
  }, []);
  return null;
}
