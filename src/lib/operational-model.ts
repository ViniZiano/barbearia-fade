import type { Appointment, Snapshot } from "./types";
import { dayKey, localDate, addDay } from "./time";
export function dailyAppointments(data: Snapshot, now = new Date()) {
  const today = dayKey(now, data.settings.timezone);
  const active = data.appointments.filter((a) =>
    ["pending", "confirmed"].includes(a.status),
  );
  const current = active
    .filter((a) => a.attendance === "in_progress")
    .sort((a, b) => a.start_at.localeCompare(b.start_at))[0];
  const upcoming = active
    .filter(
      (a) =>
        a.attendance === "not_started" &&
        dayKey(a.start_at, data.settings.timezone) === today &&
        new Date(a.start_at) >= now,
    )
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  return {
    today,
    current,
    next: current || upcoming[0],
    upcoming,
    remaining: upcoming.length + (current ? 1 : 0),
  };
}
export function freeIntervals(data: Snapshot, date: string, now = new Date()) {
  const s = data.settings,
    today = dayKey(now, s.timezone);
  if (
    date < today ||
    date > addDay(today, s.horizon) ||
    s.closedDays.includes(new Date(date + "T12:00:00Z").getUTCDay())
  )
    return [];
  const dayStart = localDate(date, 0, s.timezone).getTime(),
    earliest = now.getTime() + s.minNotice * 60000;
  const work = [
    [s.opening, Math.min(s.closing, Math.max(s.opening, s.breakStart))],
    [Math.max(s.opening, Math.min(s.closing, s.breakEnd)), s.closing],
  ]
    .filter(([a, b]) => b > a)
    .map(([a, b]) => [
      Math.max(localDate(date, a, s.timezone).getTime(), earliest),
      localDate(date, b, s.timezone).getTime(),
    ]);
  const busy = [
    ...data.appointments
      .filter((a) => !["cancelled", "no_show"].includes(a.status))
      .map((a) => [
        new Date(a.start_at).getTime(),
        new Date(a.occupied_until).getTime(),
      ]),
    ...data.blocks.map((b) => [
      new Date(b.start_at).getTime(),
      new Date(b.end_at).getTime(),
    ]),
  ]
    .filter(
      ([a, b]) =>
        b > dayStart && a < localDate(addDay(date, 1), 0, s.timezone).getTime(),
    )
    .sort((a, b) => a[0] - b[0]);
  const result: { start: string; end: string; minutes: number }[] = [];
  for (const [start, end] of work) {
    let cursor = start;
    for (const [a, b] of busy) {
      if (b <= cursor || a >= end) continue;
      if (a > cursor) push(cursor, Math.min(a, end));
      cursor = Math.max(cursor, b);
    }
    if (cursor < end) push(cursor, end);
  }
  function push(start: number, end: number) {
    const minutes = Math.floor((end - start) / 60000);
    if (minutes >= 5)
      result.push({
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
        minutes,
      });
  }
  return result;
}
export const greeting = (now: Date, zone: string) => {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
};
