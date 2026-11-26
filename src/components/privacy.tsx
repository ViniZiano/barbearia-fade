"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Eye, EyeOff } from "lucide-react";
import { money } from "@/lib/types";
const Privacy = createContext({ hidden: false, toggle: () => {} });
export function MoneyPrivacy({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const [hidden, setHidden] = useState(true);
  const key = `ph:financial-privacy:${userId}`;
  useEffect(() => {
    const read = () => {
      try {
        setHidden(localStorage.getItem(key) !== "visible");
      } catch {
        setHidden(true);
      }
    };
    read();
    const changed = (event: StorageEvent) => {
      if (event.key === key || event.key === null) read();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [key]);
  function toggle() {
    setHidden((previous) => {
      const next = !previous;
      try {
        localStorage.setItem(key, next ? "hidden" : "visible");
      } catch {}
      return next;
    });
  }
  return (
    <Privacy.Provider value={{ hidden, toggle }}>{children}</Privacy.Provider>
  );
}
export function usePrivateMoney() {
  const { hidden } = useContext(Privacy);
  return (value: number) => (hidden ? "R$ ••••••" : money(value));
}
export function PrivacyButton() {
  const { hidden, toggle } = useContext(Privacy);
  return (
    <button
      type="button"
      className="icon-btn privacy-toggle"
      aria-label={hidden ? "Mostrar valores" : "Ocultar valores"}
      aria-pressed={!hidden}
      onClick={toggle}
    >
      {hidden ? <Eye size={19} /> : <EyeOff size={19} />}
    </button>
  );
}
export function PrivateValue({
  value,
  sign = "",
}: {
  value: number;
  sign?: string;
}) {
  const { hidden } = useContext(Privacy);
  return (
    <span className="private-value" key={hidden ? "hidden" : value}>
      {hidden ? "R$ ••••••" : sign + money(value)}
    </span>
  );
}
