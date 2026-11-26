import { addDay, dayKey, localDate } from "./time";
import type { Query } from "./db";
import { settings } from "./db";
import type { Service } from "./types";
import { fail } from "./security";
export async function workingHours(
  tx: Query,
  date: string,
  professionalId = "ph",
) {
  const s = await settings(tx);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const custom = (
    await tx.query(
      "SELECT * FROM weekly_hours WHERE professional_id=$1 AND weekday=$2",
      [professionalId, weekday],
    )
  ).rows[0];
  return custom
    ? {
        ...s,
        opening: custom.opening,
        closing: custom.closing,
        breakStart: custom.break_start,
        breakEnd: custom.break_end,
        closed: custom.closed,
      }
    : { ...s, closed: s.closedDays.includes(weekday) };
}
export async function selectedServices(
  tx: Query,
  ids: string[],
): Promise<Service[]> {
  if (!ids.length || new Set(ids).size !== ids.length)
    fail("Selecione os serviços.");
  const rows = (
    await tx.query<Service>(
      "SELECT * FROM services WHERE active=true AND id=ANY($1::text[])",
      [ids],
    )
  ).rows;
  if (rows.length !== ids.length) fail("Um serviço não está mais disponível.");
  return rows;
}
export async function availability(
  tx: Query,
  date: string,
  serviceIds: string[],
  exclude?: string,
  now = new Date(),
  professionalId = "ph",
) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(Date.parse(date)) ||
    new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date
  )
    fail("Data inválida.");
  if (exclude) {
    const original = (
      await tx.query("SELECT professional_id FROM appointments WHERE id=$1", [
        exclude,
      ])
    ).rows[0];
    if (original) professionalId = original.professional_id;
  }
  const professional = (
    await tx.query("SELECT id FROM professionals WHERE id=$1 AND active=true", [
      professionalId,
    ])
  ).rows[0];
  if (!professional) return [];
  const s = await workingHours(tx, date, professionalId);
  const services = await selectedServices(tx, serviceIds);
  const duration = services.reduce((a, b) => a + b.duration, 0),
    preparation = services.reduce((a, b) => a + b.preparation, 0);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(Date.parse(date)) ||
    new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date
  )
    fail("Data inválida.");
  const today = dayKey(now, s.timezone);
  if (date < today || date > addDay(today, s.horizon) || s.closed) return [];
  const busy = (
    await tx.query(
      "SELECT start_at,end_at FROM schedule_occupancy WHERE professional_id=$1 AND start_at<$2 AND end_at>$3 AND ($4::text IS NULL OR appointment_id IS DISTINCT FROM $4)",
      [
        professionalId,
        localDate(addDay(date, 1), 0, s.timezone).toISOString(),
        localDate(date, 0, s.timezone).toISOString(),
        exclude || null,
      ],
    )
  ).rows;
  const slots: string[] = [];
  for (
    let m = s.opening;
    m + duration + preparation <= s.closing;
    m += s.slotStep
  ) {
    if (m < s.breakEnd && m + duration + preparation > s.breakStart) continue;
    const start = localDate(date, m, s.timezone),
      end = new Date(start.getTime() + (duration + preparation) * 60000);
    if (start.getTime() < now.getTime() + s.minNotice * 60000) continue;
    if (
      !busy.some(
        (b) => new Date(b.start_at) < end && new Date(b.end_at) > start,
      )
    )
      slots.push(start.toISOString());
  }
  return slots;
}
