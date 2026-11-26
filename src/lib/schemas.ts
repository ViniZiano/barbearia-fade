import { z } from "zod";
z.config(z.locales.pt());
const validDdds = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35,
  37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64,
  65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88,
  89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);
export const phoneSchema = z
  .string()
  .transform((v) => v.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, ""))
  .pipe(
    z
      .string()
      .regex(
        /^[1-9]{2}(?:9\d{8}|[2-5]\d{7})$/,
        "Informe um telefone brasileiro com DDD.",
      ),
  )
  .refine(
    (v) => validDdds.has(Number(v.slice(0, 2))),
    "Informe um DDD brasileiro válido.",
  );
export const customerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: phoneSchema,
  email: z.union([z.email(), z.literal("")]).optional(),
  notes: z.string().max(1000).default(""),
  communication: z.boolean().default(false),
});
export const bookingSchema = customerSchema.extend({
  professionalId: z.string().min(1).max(100).default("ph"),
  serviceIds: z
    .array(z.string())
    .min(1)
    .max(8)
    .refine((a) => new Set(a).size === a.length),
  start: z.iso.datetime({ offset: true }),
  source: z
    .enum(["public", "manual", "whatsapp", "phone", "walkin"])
    .default("public"),
  key: z.string().min(16).max(100),
});
export const serviceSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(100),
  description: z.string().max(500).default(""),
  price: z.number().int().min(0).max(10000000),
  duration: z.number().int().min(5).max(480),
  preparation: z.number().int().min(0).max(120),
  category: z.string().min(1).max(60),
  active: z.boolean(),
});
export const settingsSchema = z
  .object({
    name: z.string().min(2).max(100),
    professional: z.string().min(1).max(100),
    phone: z.string().max(30),
    address: z.string().max(300),
    timezone: z.string().refine((v) => {
      try {
        new Intl.DateTimeFormat("pt-BR", { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }),
    opening: z.number().int().min(0).max(1439),
    closing: z.number().int().min(1).max(1440),
    breakStart: z.number().int().min(0).max(1440),
    breakEnd: z.number().int().min(0).max(1440),
    closedDays: z.array(z.number().int().min(0).max(6)),
    slotStep: z.number().int().min(5).max(120),
    minNotice: z.number().int().min(0).max(10080),
    horizon: z.number().int().min(1).max(365),
    cancellationHours: z.number().int().min(0).max(168),
    requireConfirmation: z.boolean(),
    monthlyGoal: z.number().int().min(0).max(100000000),
    loyaltyVisits: z.number().int().min(0).max(100),
    loyaltyBenefit: z.string().max(200),
  })
  .refine(
    (v) => v.closing > v.opening && v.breakEnd >= v.breakStart,
    "Revise o expediente e o intervalo.",
  );
