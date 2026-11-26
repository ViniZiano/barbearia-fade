"use client";

import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";

export type PasswordRule = {
  id: string;
  label: string;
  test: (value: string) => boolean;
};
export type EvaluatedRule = PasswordRule & { met: boolean };
export type UsePasswordStrengthOptions = {
  rules?: readonly PasswordRule[];
  labels?: readonly string[];
  announceDelay?: number;
};
export type PasswordStrengthState = {
  score: number;
  max: number;
  label: string;
  rules: EvaluatedRule[];
  announcement: string;
};

// Estes são requisitos de composição, não uma estimativa de resistência da senha.
export const defaultPasswordRules: readonly PasswordRule[] = [
  {
    id: "uppercase",
    label: "Uma letra maiúscula",
    test: (value) => /\p{Lu}/u.test(value),
  },
  {
    id: "number",
    label: "Um número",
    test: (value) => /[0-9]/.test(value),
  },
];
const defaultLabels = [
  "Inclua maiúscula e número",
  "Falta um requisito",
  "Requisitos atendidos",
] as const;

export function usePasswordStrength(
  value: string,
  {
    rules = defaultPasswordRules,
    labels = defaultLabels,
    announceDelay = 700,
  }: UsePasswordStrengthOptions = {},
): PasswordStrengthState {
  const state = useMemo(() => {
    const evaluated = rules.map((rule) => ({ ...rule, met: rule.test(value) }));
    const score = evaluated.filter((rule) => rule.met).length;
    const label = labels[Math.min(score, labels.length - 1)] ?? "";
    const unmet = evaluated.filter((rule) => !rule.met);
    const announcement = value
      ? unmet.length
        ? `Falta incluir: ${unmet.map((rule) => rule.label.toLowerCase()).join(" e ")}.`
        : "Letra maiúscula e número presentes."
      : "";
    return { score, max: rules.length, label, rules: evaluated, announcement };
  }, [value, rules, labels]);
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    if (!state.announcement) {
      setAnnouncement("");
      return;
    }
    const timer = setTimeout(
      () => setAnnouncement(state.announcement),
      announceDelay,
    );
    return () => clearTimeout(timer);
  }, [state.announcement, announceDelay]);
  return { ...state, announcement };
}

export type PasswordStrengthProps = UsePasswordStrengthOptions & {
  value: string;
  showRules?: boolean;
  className?: string;
  id?: string;
};
export function PasswordStrength({
  value,
  rules,
  labels,
  announceDelay,
  showRules = true,
  className = "",
  id,
}: PasswordStrengthProps) {
  const state = usePasswordStrength(value, { rules, labels, announceDelay });
  return (
    <div id={id} className={`password-requirements ${className}`}>
      <div
        role="meter"
        aria-label="Requisitos da senha"
        aria-valuemin={0}
        aria-valuemax={state.max}
        aria-valuenow={state.score}
        aria-valuetext={state.label}
        className="password-requirements-meter"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, state.max)},minmax(0,1fr))`,
        }}
      >
        {state.rules.map((rule) => (
          <span
            key={rule.id}
            className={rule.met ? "met" : ""}
            aria-hidden="true"
          />
        ))}
      </div>
      <span className="password-requirements-label">{state.label}</span>
      {showRules && (
        <ul>
          {state.rules.map((rule) => (
            <li key={rule.id} data-met={rule.met}>
              <span className="password-rule-check" aria-hidden="true">
                {rule.met && <Check size={11} />}
              </span>
              <span>{rule.label}</span>
              <span className="visually-hidden">
                {rule.met ? ": atendido" : ": não atendido"}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="visually-hidden" aria-live="polite" aria-atomic="true">
        {state.announcement}
      </p>
    </div>
  );
}
export default PasswordStrength;
