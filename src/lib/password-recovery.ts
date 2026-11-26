import nodemailer from "nodemailer";
import { z } from "zod";
import { locked, type Database } from "./db";
import { audit, hash, secret, rateLimit, passwordHash, fail } from "./security";
import { clientPasswordHash } from "./client-password";
import { authOrigin, recoveryConfigured } from "./auth-config";
export type RecoveryMessage = { to: string; subject: string; text: string };
export type MailSender = (message: RecoveryMessage) => Promise<void>;
export const recoveryMessage =
  "Se houver uma conta elegível, você receberá as instruções para redefinir a senha.";
const audienceSchema = z.enum(["admin", "client"]);
export async function deliverRecovery(message: RecoveryMessage) {
  if (!recoveryConfigured())
    throw Error("E-mail de recuperação não configurado.");
  const server = new URL(process.env.SMTP_URL!);
  if (!["smtp:", "smtps:"].includes(server.protocol))
    throw Error("SMTP inválido.");
  const transport = nodemailer.createTransport({
    host: server.hostname,
    port: Number(server.port || (server.protocol === "smtps:" ? 465 : 587)),
    secure: server.protocol === "smtps:",
    requireTLS: server.protocol !== "smtps:",
    auth: server.username
      ? {
          user: decodeURIComponent(server.username),
          pass: decodeURIComponent(server.password),
        }
      : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  await transport.sendMail({
    from: process.env.MAIL_FROM!,
    ...message,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
export async function requestPasswordReset(
  input: unknown,
  db: Database,
  send: MailSender = deliverRecovery,
  schedule?: (delivery: () => Promise<void>) => void,
) {
  const p = z
    .object({
      audience: audienceSchema,
      email: z
        .email()
        .max(254)
        .transform((v) => v.trim().toLowerCase()),
    })
    .parse(input);
  await rateLimit(db, "password-reset-global", 100);
  await rateLimit(db, "password-reset:" + p.audience + ":" + p.email, 5);
  const rows = (
    await db.query(
      p.audience === "admin"
        ? "SELECT id,email,password_hash FROM users WHERE lower(email)=$1 AND role='admin' AND id<>'demo'"
        : "SELECT id,email,password_hash FROM client_accounts WHERE lower(email)=$1 AND deleted_at IS NULL",
      [p.email],
    )
  ).rows;
  // An ambiguous client e-mail cannot select an account; existing recovery codes still work.
  if (rows.length !== 1 || !rows[0].password_hash)
    return { ok: true, message: recoveryMessage };
  const a = rows[0],
    token = secret();
  await locked(db, async (tx) => {
    await tx.query(
      "DELETE FROM password_resets WHERE expires_at<now() OR (audience=$1 AND target_id=$2)",
      [p.audience, a.id],
    );
    await tx.query(
      "INSERT INTO password_resets(token_hash,audience,target_id,password_snapshot) VALUES($1,$2,$3,$4)",
      [hash(token), p.audience, a.id, a.password_hash],
    );
    await audit(tx, "auth.reset_requested", a.id, p.audience + ":" + a.id);
  });
  const url = `${authOrigin()}/${p.audience === "admin" ? "admin" : "cliente"}/redefinir?token=${encodeURIComponent(token)}`;
  const delivery = async () => {
    try {
      await send({
        to: a.email,
        subject: "Redefina sua senha · Fade",
        text: `Recebemos um pedido para redefinir sua senha na Fade.\n\nUse este link em até 15 minutos:\n${url}\n\nO link funciona uma única vez. Se não foi você, ignore esta mensagem. Sua senha continua a mesma.`,
      });
    } catch {
      await db.query("DELETE FROM password_resets WHERE token_hash=$1", [
        hash(token),
      ]);
      console.error("AUTH_RECOVERY_DELIVERY_FAILED");
    }
  };
  if (schedule) schedule(delivery);
  else await delivery();
  return { ok: true, message: recoveryMessage };
}
export async function resetPassword(input: unknown, db: Database) {
  const p = z
    .object({
      audience: audienceSchema,
      token: z.string().min(32).max(100),
      password: z.string().min(12, "Use pelo menos 12 caracteres.").max(128),
    })
    .parse(input);
  await rateLimit(db, "password-reset-confirm-global", 100);
  await rateLimit(db, "password-reset-confirm:" + hash(p.token), 8);
  const nextHash =
    p.audience === "admin"
      ? passwordHash(p.password)
      : await clientPasswordHash(p.password);
  const recoveryCode = p.audience === "client" ? "PH-" + secret() : undefined;
  return locked(db, async (tx) => {
    const reset = (
      await tx.query(
        "DELETE FROM password_resets WHERE token_hash=$1 AND audience=$2 AND expires_at>now() RETURNING target_id,password_snapshot",
        [hash(p.token), p.audience],
      )
    ).rows[0];
    if (!reset)
      fail("Este link expirou ou já foi utilizado. Solicite outro.", 400);
    const rows = (
      await tx.query(
        p.audience === "admin"
          ? "UPDATE users SET password_hash=$1 WHERE id=$2 AND password_hash=$3 AND role='admin' AND id<>'demo' RETURNING id"
          : "UPDATE client_accounts SET password_hash=$1,recovery_hash=$4,updated_at=now() WHERE id=$2 AND password_hash=$3 AND deleted_at IS NULL RETURNING id",
        p.audience === "admin"
          ? [nextHash, reset.target_id, reset.password_snapshot]
          : [
              nextHash,
              reset.target_id,
              reset.password_snapshot,
              hash(recoveryCode!),
            ],
      )
    ).rows;
    if (!rows.length)
      fail("Este link não está mais disponível. Solicite outro.", 400);
    await tx.query(
      p.audience === "admin"
        ? "DELETE FROM sessions WHERE user_id=$1"
        : "DELETE FROM client_sessions WHERE account_id=$1",
      [reset.target_id],
    );
    await tx.query(
      "DELETE FROM password_resets WHERE audience=$1 AND target_id=$2",
      [p.audience, reset.target_id],
    );
    await audit(
      tx,
      "auth.password_reset",
      reset.target_id,
      p.audience + ":" + reset.target_id,
    );
    return { ok: true, ...(recoveryCode ? { recoveryCode } : {}) };
  });
}
