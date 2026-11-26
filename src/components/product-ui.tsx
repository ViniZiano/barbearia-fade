"use client";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { labels } from "@/lib/types";
export function ActionButton({
  primary = false,
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      {...props}
      type={props.type || "button"}
      className={`btn ${primary ? "primary" : ""} ${className}`}
    >
      {children}
    </button>
  );
}
export function StatusBadge({
  status,
  attendance,
}: {
  status: string;
  attendance?: string;
}) {
  return (
    <span
      className={`badge ${attendance === "in_progress" ? "in-progress" : status}`}
    >
      {attendance === "in_progress"
        ? "Em atendimento"
        : labels[status] || status}
    </span>
  );
}
export function SectionTitle({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="product-section-title">
      <h2>{children}</h2>
      {action}
    </div>
  );
}
export function PaymentOptions({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="payment-options">
      {[
        ["pix", "Pix"],
        ["cash", "Dinheiro"],
        ["card", "Cartão"],
      ].map(([key, label]) => (
        <ActionButton
          key={key}
          aria-pressed={
            key === "card" ? ["debit", "credit"].includes(value) : value === key
          }
          className={
            (
              key === "card"
                ? ["debit", "credit"].includes(value)
                : value === key
            )
              ? "selected"
              : ""
          }
          onClick={() => onChange(key === "card" ? "credit" : key)}
        >
          {label}
        </ActionButton>
      ))}
      {["debit", "credit"].includes(value) && (
        <div className="card-options">
          {[
            ["credit", "Crédito"],
            ["debit", "Débito"],
          ].map(([key, label]) => (
            <ActionButton
              key={key}
              aria-pressed={value === key}
              className={value === key ? "selected" : ""}
              onClick={() => onChange(key)}
            >
              {label}
            </ActionButton>
          ))}
        </div>
      )}
    </div>
  );
}
