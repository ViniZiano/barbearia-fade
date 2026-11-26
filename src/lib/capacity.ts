import type { Query } from "./db";
import { settings } from "./db";
import { availability, workingHours } from "./availability";
import { addDay, localDate } from "./time";
export type Capacity = {
  workingMinutes: number;
  bookedMinutes: number;
  blockedMinutes: number;
  freeMinutes: number;
  freeSlots: number;
  serviceName: string;
  occupation: number;
};
export async function capacity(
  tx: Query,
  date: string,
  professionalId = "ph",
): Promise<Capacity> {
  const s = await workingHours(tx, date, professionalId),
    empty = {
      workingMinutes: 0,
      bookedMinutes: 0,
      blockedMinutes: 0,
      freeMinutes: 0,
      freeSlots: 0,
      serviceName: "",
      occupation: 0,
    };
  if (s.closed) return empty;
  const intervals = [
    [s.opening, Math.min(s.closing, Math.max(s.opening, s.breakStart))],
    [Math.max(s.opening, Math.min(s.closing, s.breakEnd)), s.closing],
  ]
    .filter(([a, b]) => b > a)
    .map(([a, b]) => [
      localDate(date, a, s.timezone).getTime(),
      localDate(date, b, s.timezone).getTime(),
    ]);
  const rows = (
    await tx.query(
      "SELECT * FROM schedule_occupancy WHERE start_at<$1 AND end_at>$2 AND professional_id=$3",
      [
        localDate(addDay(date, 1), 0, s.timezone).toISOString(),
        localDate(date, 0, s.timezone).toISOString(),
        professionalId,
      ],
    )
  ).rows;
  const intersection = (start: number, end: number) =>
    intervals.reduce(
      (n, [a, b]) =>
        n + Math.max(0, Math.min(end, b) - Math.max(start, a)) / 60000,
      0,
    );
  const workingMinutes = intervals.reduce(
      (n, [a, b]) => n + (b - a) / 60000,
      0,
    ),
    bookedMinutes = rows
      .filter((r) => r.appointment_id)
      .reduce(
        (n, r) =>
          n +
          intersection(
            new Date(r.start_at).getTime(),
            new Date(r.end_at).getTime(),
          ),
        0,
      ),
    blockedMinutes = rows
      .filter((r) => r.block_id)
      .reduce(
        (n, r) =>
          n +
          intersection(
            new Date(r.start_at).getTime(),
            new Date(r.end_at).getTime(),
          ),
        0,
      );
  const current = Date.now() + s.minNotice * 60000;
  let freeMinutes = 0;
  for (const [a, b] of intervals) {
    let cursor = Math.max(a, current);
    for (const r of rows.sort(
      (x, y) => new Date(x.start_at).getTime() - new Date(y.start_at).getTime(),
    )) {
      const from = new Date(r.start_at).getTime(),
        to = new Date(r.end_at).getTime();
      if (to <= cursor || from >= b) continue;
      freeMinutes += Math.max(0, Math.min(from, b) - cursor) / 60000;
      cursor = Math.max(cursor, to);
    }
    freeMinutes += Math.max(0, b - cursor) / 60000;
  }
  const service = (
    await tx.query(
      "SELECT * FROM services WHERE active=true ORDER BY CASE WHEN category='Corte' THEN 0 ELSE 1 END,duration LIMIT 1",
    )
  ).rows[0];
  let freeSlots = 0,
    next = 0;
  if (service)
    for (const start of await availability(
      tx,
      date,
      [service.id],
      undefined,
      new Date(),
      professionalId,
    )) {
      const at = new Date(start).getTime();
      if (at >= next) {
        freeSlots++;
        next = at + (service.duration + service.preparation) * 60000;
      }
    }
  return {
    workingMinutes,
    bookedMinutes,
    blockedMinutes,
    freeMinutes: Math.floor(freeMinutes),
    freeSlots,
    serviceName: service?.name || "",
    occupation: workingMinutes
      ? Math.round(
          (bookedMinutes / Math.max(1, workingMinutes - blockedMinutes)) * 100,
        )
      : 0,
  };
}
export async function teamCapacity(tx: Query, date: string): Promise<Capacity> {
  const professionals = (
    await tx.query("SELECT id FROM professionals WHERE active=true")
  ).rows;
  const total: Capacity = {
    workingMinutes: 0,
    bookedMinutes: 0,
    blockedMinutes: 0,
    freeMinutes: 0,
    freeSlots: 0,
    serviceName: "",
    occupation: 0,
  };
  for (const p of professionals) {
    const c = await capacity(tx, date, p.id);
    total.workingMinutes += c.workingMinutes;
    total.bookedMinutes += c.bookedMinutes;
    total.blockedMinutes += c.blockedMinutes;
    total.freeMinutes += c.freeMinutes;
    total.freeSlots += c.freeSlots;
    total.serviceName = c.serviceName || total.serviceName;
  }
  total.occupation = total.workingMinutes
    ? Math.round(
        (total.bookedMinutes /
          Math.max(1, total.workingMinutes - total.blockedMinutes)) *
          100,
      )
    : 0;
  return total;
}
