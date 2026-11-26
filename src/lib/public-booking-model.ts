import { addDay } from "./time";
export function formatBookingPhone(value: string) {
  let digits = value.replace(/\D/g, "");
  if (/^55\d{10,11}$/.test(digits)) digits = digits.slice(2);
  if (digits.length > 11) return value;
  if (digits.length < 3) return digits.length ? `(${digits}` : "";
  const rest = digits.slice(2),
    split = rest.length > 8 ? 5 : 4;
  return `(${digits.slice(0, 2)}) ${rest.slice(0, split)}${rest.length > split ? "-" + rest.slice(split) : ""}`;
}
export function slotPeriods(slots: string[], zone: string) {
  const groups = [
    { name: "Manhã", slots: [] as string[] },
    { name: "Tarde", slots: [] as string[] },
    { name: "Noite", slots: [] as string[] },
  ];
  for (const slot of [...slots].sort(
    (a, b) => new Date(a).getTime() - new Date(b).getTime(),
  )) {
    const hour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hour: "2-digit",
        hourCycle: "h23",
      }).format(new Date(slot)),
    );
    groups[hour < 12 ? 0 : hour < 18 ? 1 : 2].slots.push(slot);
  }
  return groups.filter((g) => g.slots.length > 0);
}
export function weekContaining(date: string, today: string) {
  const distance = Math.floor(
    (Date.parse(date + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) /
      86400000,
  );
  return addDay(today, Math.floor(Math.max(0, distance) / 7) * 7);
}
export function calendarMonth(month: string) {
  const first = month + "-01",
    offset = (new Date(first + "T12:00:00Z").getUTCDay() + 6) % 7,
    length = new Date(
      Number(month.slice(0, 4)),
      Number(month.slice(5, 7)),
      0,
    ).getDate();
  return {
    offset,
    days: Array.from(
      { length },
      (_, i) => month + "-" + String(i + 1).padStart(2, "0"),
    ),
  };
}
export function shiftMonth(month: string, direction: number) {
  const date = new Date(month + "-01T12:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + direction);
  return date.toISOString().slice(0, 7);
}
