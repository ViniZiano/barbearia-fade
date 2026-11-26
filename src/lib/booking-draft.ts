import { z } from "zod";
const key = "ph-booking-draft";
const draftSchema = z.object({
  professionalId: z.string().min(1).max(100).optional(),
  services: z.array(z.string().min(1).max(100)).min(1).max(8),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start: z.iso.datetime({ offset: true }),
  key: z.uuid(),
  expires: z.number(),
});
export type BookingDraft = z.infer<typeof draftSchema>;
export function parseBookingDraft(value: unknown, now = Date.now()) {
  const result = draftSchema.safeParse(value);
  return result.success &&
    result.data.expires > now &&
    result.data.expires <= now + 2 * 60 * 60 * 1000
    ? result.data
    : null;
}
export function readBookingDraft() {
  try {
    return parseBookingDraft(JSON.parse(localStorage.getItem(key) || "null"));
  } catch {
    return null;
  }
}
export function saveBookingDraft(draft: Omit<BookingDraft, "expires">) {
  const value = parseBookingDraft({
    ...draft,
    expires: Date.now() + 60 * 60 * 1000,
  });
  if (!value)
    throw Error("Escolha seu serviço e horário antes de criar a conta.");
  localStorage.setItem(key, JSON.stringify(value));
}
export function clearBookingDraft() {
  try {
    localStorage.removeItem(key);
  } catch {}
}
