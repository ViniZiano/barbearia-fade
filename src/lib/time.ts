import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
export const dayKey = (
  date: Date | string = new Date(),
  zone = "America/Sao_Paulo",
) => formatInTimeZone(date, zone, "yyyy-MM-dd");
export const localDate = (day: string, minutes: number, zone: string) =>
  fromZonedTime(
    `${day}T${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00`,
    zone,
  );
export const clock = (date: Date | string, zone = "America/Sao_Paulo") =>
  formatInTimeZone(date, zone, "HH:mm");
export const addDay = (day: string, n: number) =>
  new Date(new Date(`${day}T12:00:00Z`).getTime() + n * 86400000)
    .toISOString()
    .slice(0, 10);
