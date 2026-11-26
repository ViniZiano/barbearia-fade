import type { Snapshot, Row } from "./types";
import { dayKey, addDay } from "./time";
export function metrics(
  data: Snapshot & { refunds?: Row[] },
  from: string,
  to: string,
) {
  const zone = data.settings.timezone;
  const inRange = (d: string) => {
    const k = dayKey(d, zone);
    return k >= from && k <= to;
  };
  const payments = data.payments.filter((p) => inRange(p.received_at)),
    refunds = (data.refunds || []).filter((r) => inRange(r.created_at));
  const received = payments.reduce((a, p) => a + p.amount, 0),
    returned = refunds.reduce((a, p) => a + p.amount, 0);
  const expenses = data.expenses
    .filter(
      (e) =>
        String(e.date).slice(0, 10) >= from &&
        String(e.date).slice(0, 10) <= to,
    )
    .reduce((a, e) => a + e.amount, 0);
  const bookings = data.appointments.filter((a) => inRange(a.start_at)),
    completed = bookings.filter((a) => a.status === "completed");
  const paidIds = new Set(
    payments.filter((p) => p.appointment_id).map((p) => p.appointment_id),
  );
  return {
    received,
    returned,
    net: received - returned,
    expenses,
    result: received - returned - expenses,
    bookings,
    completed,
    ticket: paidIds.size
      ? Math.round(
          (payments
            .filter((p) => p.appointment_id)
            .reduce((n, p) => n + p.amount, 0) -
            refunds
              .filter((r) =>
                payments.some((p) => p.id === r.payment_id && p.appointment_id),
              )
              .reduce((n, r) => n + r.amount, 0)) /
            paidIds.size,
        )
      : 0,
    pending: bookings
      .filter((a) => !["cancelled", "no_show"].includes(a.status))
      .reduce((n, a) => n + Math.max(0, a.total - a.discount - a.paid), 0),
    cancelled: bookings.filter((a) => a.status === "cancelled").length,
    noShows: bookings.filter((a) => a.status === "no_show").length,
    cuts: completed.reduce(
      (n, a) => n + a.services.filter((s) => s.category === "Corte").length,
      0,
    ),
    discounts: completed.reduce((n, a) => n + a.discount, 0),
  };
}
export function revenueSeries(data: Snapshot, from: string, to: string) {
  const rows = [];
  for (let day = from; day <= to && rows.length < 366; day = addDay(day, 1)) {
    const m = metrics(data, day, day);
    rows.push({
      date: day,
      received: m.received,
      completed: m.completed.length,
    });
  }
  return rows;
}
