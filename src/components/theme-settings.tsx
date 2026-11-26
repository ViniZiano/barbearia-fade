"use client";
import { useEffect, useState } from "react";
import { Check, Moon, Sun } from "lucide-react";

export function ThemeSettings() {
  const [theme, setTheme] = useState("dark");
  useEffect(() => {
    const sync = () =>
      setTheme(
        document.documentElement.dataset.theme === "light" ? "light" : "dark",
      );
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    sync();
    return () => observer.disconnect();
  }, []);
  function choose(value: string) {
    document.documentElement.dataset.theme = value;
    setTheme(value);
    try {
      localStorage.setItem("ph-theme", value);
    } catch {
      /* The current page can still change theme. */
    }
  }
  return (
    <section
      className="panel theme-settings"
      aria-labelledby="appearance-title"
    >
      <span className="eyebrow">APARÊNCIA</span>
      <h2 id="appearance-title">Seu jeito de visualizar</h2>
      <p>
        Escolha o tema para este navegador. A preferência também vale para o
        agendamento e Minha Conta.
      </p>
      <div
        className="theme-options"
        role="group"
        aria-label="Tema da plataforma"
      >
        {(
          [
            ["dark", "Escuro", Moon],
            ["light", "Claro", Sun],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            aria-pressed={theme === value}
            onClick={() => choose(value)}
          >
            <Icon size={18} aria-hidden="true" /> {label}
            {theme === value && <Check size={16} aria-hidden="true" />}
          </button>
        ))}
      </div>
    </section>
  );
}
