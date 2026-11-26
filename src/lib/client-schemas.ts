import { z } from "zod";
import { customerSchema, phoneSchema } from "./schemas";
export const clientPasswordSchema = z
  .string()
  .min(12, "Use pelo menos 12 caracteres na senha.")
  .max(128, "Use até 128 caracteres na senha.");
export const clientRegisterSchema = customerSchema
  .pick({ name: true, phone: true, email: true })
  .extend({
    password: clientPasswordSchema,
    claimToken: z.string().min(32).max(100).optional(),
  });
export const clientSignupSchema = clientRegisterSchema.extend({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  website: z.string().max(0, "Não foi possível enviar o cadastro.").optional(),
});
export const clientLoginSchema = z
  .object({
    phone: phoneSchema.optional(),
    email: z
      .email()
      .max(254)
      .transform((v) => v.trim().toLowerCase())
      .optional(),
    password: z.string().min(1).max(128),
  })
  .refine((v) => !!v.phone !== !!v.email, {
    message: "Informe seu e-mail ou WhatsApp.",
    path: ["phone"],
  });
export const clientRecoverSchema = z.object({
  phone: phoneSchema,
  recoveryCode: z.string().min(32).max(100),
  password: clientPasswordSchema,
});
