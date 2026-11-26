import type { Row, Snapshot } from "./types";
import { metrics } from "./metrics";
import { dayKey, localDate } from "./time";

export const FINANCIAL_TIMEZONE = "America/Recife";
export const financialDay = (
  now: Date | string = new Date(),
  zone = FINANCIAL_TIMEZONE,
) => dayKey(now, zone);
export function financialMetrics(data: Snapshot, from: string, to: string) {
  return metrics(
    {
      ...data,
      settings: {
        ...data.settings,
        timezone: data.settings.timezone || FINANCIAL_TIMEZONE,
      },
    },
    from,
    to,
  );
}
export type Movement = {
  id: string;
  kind: "payment" | "expense" | "refund";
  date: string;
  day: string;
  title: string;
  description: string;
  amount: number;
  record: Row;
};
export function movements(data: Snapshot): Movement[] {
  const zone = data.settings.timezone || FINANCIAL_TIMEZONE;
  const service = (id: string) =>
    data.appointments
      .find((a) => a.id === id)
      ?.services.map((s) => s.name)
      .join(" + ") || "Recebimento";
  return [
    ...data.payments.map((p) => ({
      id: p.id,
      kind: "payment" as const,
      date: p.received_at,
      day: financialDay(p.received_at, zone),
      title: p.customer_name,
      description: p.package_name
        ? `Pacote ? ${p.package_name}`
        : service(p.appointment_id),
      amount: p.amount,
      record: p,
    })),
    ...data.expenses.map((e) => ({
      id: e.id,
      kind: "expense" as const,
      date: localDate(String(e.date).slice(0, 10), 720, zone).toISOString(),
      day: String(e.date).slice(0, 10),
      title: e.description,
      description: e.category,
      amount: -e.amount,
      record: e,
    })),
    ...data.refunds.map((r) => ({
      id: r.id,
      kind: "refund" as const,
      date: r.created_at,
      day: financialDay(r.created_at, zone),
      title:
        data.payments.find((p) => p.id === r.payment_id)?.customer_name ||
        "Estorno",
      description: "Devolução registrada",
      amount: -r.amount,
      record: r,
    })),
  ].sort((a, b) => {
    // Expense eligibility uses its accounting date; ordering uses its actual registration time.
    const timestamp = (v: Movement) =>
      new Date(
        v.kind === "expense" ? v.record.created_at || v.date : v.date,
      ).getTime();
    return timestamp(b) - timestamp(a) || b.id.localeCompare(a.id);
  });
}
