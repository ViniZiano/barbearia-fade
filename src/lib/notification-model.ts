import { addDay, dayKey, clock } from "./time";
import type { Row } from "./types";
export const notificationTitles: Record<string, string> = {
  booking_created: "Novo agendamento",
  booking_pending: "Agendamento aguardando confirmação",
  booking_cancelled: "Agendamento cancelado",
  booking_rescheduled: "Agendamento remarcado",
  slot_released: "Horário liberado",
  upcoming: "Atendimento próximo",
  payment_pending: "Pagamento pendente",
};
export function notificationDate(
  value: string,
  zone: string,
  now = new Date(),
) {
  const date = dayKey(value, zone),
    today = dayKey(now, zone);
  const label =
    date === today
      ? "hoje"
      : date === addDay(today, 1)
        ? "amanhã"
        : new Date(value).toLocaleDateString("pt-BR", {
            timeZone: zone,
            day: "numeric",
            month: "long",
            ...(date.slice(0, 4) !== today.slice(0, 4)
              ? { year: "numeric" }
              : {}),
          });
  return `${label} às ${clock(value, zone)}`;
}
export function notificationDescription(
  n: Row,
  zone: string,
  now = new Date(),
) {
  const p = n.payload || {};
  if (!p.customer || !p.start || !p.services?.length) return n.detail;
  const service = p.services.join(" + "),
    when = notificationDate(p.start, zone, now),
    name = p.customer;
  switch (n.kind) {
    case "booking_created":
      return `${name} reservou ${service} para ${when}.`;
    case "booking_pending":
      return `${name} reservou ${service} para ${when}.`;
    case "booking_cancelled":
      return `${name} cancelou ${service} de ${when}.${p.slotFreed ? " Horário liberado." : ""}`;
    case "booking_rescheduled":
      return `${name}: ${service} ${p.previousStart ? `mudou de ${notificationDate(p.previousStart, zone, now)} para ${when}` : `foi remarcado para ${when}`}.`;
    case "slot_released":
      return `${service} de ${name}, ${when}: horário liberado. Consulte a agenda.`;
    case "upcoming":
      return `${name} tem ${service} ${when}.`;
    case "payment_pending":
      return `${name}: ${service} de ${when} está com pagamento pendente.`;
    default:
      return `${name} · ${service} · ${when}. ${n.detail === "Uma nova reserva aguarda sua atenção." ? "" : n.detail}`.trim();
  }
}
export function notificationDay(value: string, zone: string, now = new Date()) {
  const date = dayKey(value, zone),
    today = dayKey(now, zone);
  return date === today
    ? "Hoje"
    : date === addDay(today, -1)
      ? "Ontem"
      : "Anteriores";
}
export function notificationAge(value: string, zone: string, now = new Date()) {
  const seconds = Math.max(
    0,
    (now.getTime() - new Date(value).getTime()) / 1000,
  );
  if (seconds < 60) return "Agora";
  if (seconds < 3600) return `Há ${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `Há ${Math.floor(seconds / 3600)} h`;
  return (
    new Date(value).toLocaleDateString("pt-BR", {
      timeZone: zone,
      day: "numeric",
      month: "short",
    }) +
    " · " +
    clock(value, zone)
  );
}
