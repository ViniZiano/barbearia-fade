import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { database, locked, settings, type Query, type Database } from "./db";
import { id, secret, hash, fail, audit, rateLimit } from "./security";
import { clientPasswordHash, clientPasswordMatches } from "./client-password";
import {
  clientRegisterSchema,
  clientLoginSchema,
  clientRecoverSchema,
  clientPasswordSchema,
} from "./client-schemas";
import { customerSchema } from "./schemas";
import { changeAppointment } from "./service";
import { availability } from "./availability";
import type { Row } from "./types";
import { issueSession, sessionSeconds } from "./session-policy";
export const CLIENT_COOKIE = "ph_client_session";
export const CLIENT_SESSION_SECONDS = sessionSeconds("client");
const publicAccount = (a: Row) => ({
  id: a.id,
  name: a.name,
  phone: a.phone || "",
  email: a.email || "",
  communication: a.communication,
  hasPassword: a.has_password ?? !!a.password_hash,
});
export async function clientSession(token: string | undefined, db?: Query) {
  if (!token || token.length > 100) return null;
  const row = (
    await (db || (await database())).query(
      "SELECT a.id,a.name,a.phone,a.email,a.communication,(a.password_hash IS NOT NULL) AS has_password FROM client_sessions s JOIN client_accounts a ON a.id=s.account_id WHERE s.id=$1 AND s.expires_at>now() AND a.deleted_at IS NULL",
      [hash(token)],
    )
  ).rows[0];
  return row ? publicAccount(row) : null;
}
async function account(tx: Query, accountId: string) {
  const a = (
    await tx.query(
      "SELECT * FROM client_accounts WHERE id=$1 AND deleted_at IS NULL",
      [accountId],
    )
  ).rows[0];
  if (!a) fail("Entre na sua conta para continuar.", 401);
  return a;
}
async function session(tx: Query, accountId: string, previous?: string) {
  return issueSession(tx, "client", accountId, previous);
}
export async function claimClientReservation(
  tx: Query,
  accountId: string,
  token: string,
) {
  await account(tx, accountId);
  if (token.length < 32 || token.length > 100)
    fail("Este link não pode ser vinculado.", 404);
  const a = (
    await tx.query(
      "SELECT id,client_account_id FROM appointments WHERE token_hash=$1 AND token_expires>now() FOR UPDATE",
      [hash(token)],
    )
  ).rows[0];
  if (!a || (a.client_account_id && a.client_account_id !== accountId))
    fail("Este link não pode ser vinculado.", 404);
  if (a.client_account_id === accountId) return { ok: true };
  await tx.query("UPDATE appointments SET client_account_id=$1 WHERE id=$2", [
    accountId,
    a.id,
  ]);
  await audit(tx, "client.reservation_claimed", a.id, "client:" + accountId);
  return { ok: true };
}
export async function registerClient(
  input: unknown,
  previous?: string,
  db?: Database,
) {
  const d = db || (await database()),
    p = clientRegisterSchema.parse(input);
  // These counters intentionally commit outside the account transaction, including failed attempts.
  await rateLimit(d, "client-register-global", 60);
  await rateLimit(d, "client-register:" + p.phone, 5);
  const password = await clientPasswordHash(p.password),
    recoveryCode = "PH-" + secret();
  try {
    return await locked(d, async (tx) => {
      const aid = id();
      await tx.query(
        "INSERT INTO client_accounts(id,name,phone,email,password_hash,recovery_hash) VALUES($1,$2,$3,$4,$5,$6)",
        [aid, p.name, p.phone, p.email || null, password, hash(recoveryCode)],
      );
      if (p.claimToken) await claimClientReservation(tx, aid, p.claimToken);
      const token = await session(tx, aid, previous);
      await audit(tx, "client.registered", aid, "client:" + aid);
      return {
        account: publicAccount(await account(tx, aid)),
        token,
        recoveryCode,
      };
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505")
      fail(
        "Não foi possível criar a conta com esses dados. Tente entrar ou recuperar seu acesso.",
        409,
      );
    throw e;
  }
}
export async function loginClient(
  input: unknown,
  previous?: string,
  db?: Database,
) {
  const d = db || (await database()),
    p = clientLoginSchema.parse(input);
  await rateLimit(d, "client-login-global", 500);
  await rateLimit(d, "client-login:" + (p.phone || p.email), 10);
  const matches = (
    await d.query(
      p.email
        ? "SELECT * FROM client_accounts WHERE lower(email)=$1 AND deleted_at IS NULL"
        : "SELECT * FROM client_accounts WHERE phone=$1 AND deleted_at IS NULL",
      [p.email || p.phone],
    )
  ).rows;
  const a = matches.length === 1 ? matches[0] : undefined;
  if (!(await clientPasswordMatches(p.password, a?.password_hash)))
    fail("Não foi possível entrar. Confira o WhatsApp e a senha.", 401);
  if (!a) fail("Não foi possível entrar. Confira seus dados e a senha.", 401);
  return locked(d, async (tx) => {
    const current = await account(tx, a.id);
    if (current.password_hash !== a.password_hash)
      fail("Entre novamente com sua senha atual.", 401);
    return {
      account: publicAccount(current),
      token: await session(tx, a.id, previous),
    };
  });
}
export async function recoverClient(input: unknown, db?: Database) {
  const d = db || (await database()),
    p = clientRecoverSchema.parse(input);
  await rateLimit(d, "client-recovery-global", 100);
  await rateLimit(d, "client-recovery:" + p.phone, 5);
  const password = await clientPasswordHash(p.password),
    nextCode = "PH-" + secret();
  return locked(d, async (tx) => {
    const a = (
      await tx.query(
        "SELECT * FROM client_accounts WHERE phone=$1 AND deleted_at IS NULL FOR UPDATE",
        [p.phone],
      )
    ).rows[0];
    const expected = Buffer.from(
        a?.recovery_hash || hash("missing-account"),
        "hex",
      ),
      given = Buffer.from(hash(p.recoveryCode.trim()), "hex");
    if (
      !a ||
      !a.recovery_hash ||
      expected.length !== given.length ||
      !timingSafeEqual(expected, given)
    )
      fail(
        "Não foi possível recuperar o acesso. Confira os dados informados.",
        400,
      );
    await tx.query(
      "UPDATE client_accounts SET password_hash=$1,recovery_hash=$2,updated_at=now() WHERE id=$3",
      [password, hash(nextCode), a.id],
    );
    await tx.query("DELETE FROM client_sessions WHERE account_id=$1", [a.id]);
    await audit(tx, "client.recovered", a.id, "client:" + a.id);
    return { ok: true, recoveryCode: nextCode };
  });
}
export async function logoutClient(token: string | undefined, db?: Query) {
  if (token)
    await (db || (await database())).query(
      "DELETE FROM client_sessions WHERE id=$1",
      [hash(token)],
    );
  return { ok: true };
}
export async function clientDashboard(accountId: string, db?: Database) {
  const d = db || (await database());
  return d.transaction(async (tx) => {
    const a = await account(tx, accountId),
      s = await settings(tx);
    const rows = (
      await tx.query(
        `SELECT a.id,a.professional_id,(SELECT name FROM professionals WHERE id=a.professional_id) AS professional_name,a.start_at,a.end_at,a.status,a.attendance,a.total,a.discount,
 COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.appointment_id=a.id),0)::int-COALESCE((SELECT SUM(r.amount) FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE p.appointment_id=a.id),0)::int+COALESCE((SELECT sum(pr.amount) FROM package_redemptions pr WHERE pr.appointment_id=a.id),0)::int AS paid,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('name',s.name,'price',s.price,'duration',s.duration,'service_id',s.service_id) ORDER BY s.id) FROM appointment_services s WHERE s.appointment_id=a.id),'[]') AS services
 FROM appointments a WHERE a.client_account_id=$1 ORDER BY a.start_at DESC,a.id DESC`,
        [accountId],
      )
    ).rows;
    return {
      account: publicAccount(a),
      appointments: rows,
      settings: {
        professional: s.professional,
        timezone: s.timezone,
        cancellationHours: s.cancellationHours,
        horizon: s.horizon,
        phone: s.phone,
      },
      demo: !process.env.DATABASE_URL,
    };
  });
}
export async function clientSlots(
  accountId: string,
  appointmentId: string,
  date: string,
  db?: Database,
) {
  const d = db || (await database());
  await account(d, accountId);
  const a = (
    await d.query(
      "SELECT id FROM appointments WHERE id=$1 AND client_account_id=$2",
      [appointmentId, accountId],
    )
  ).rows[0];
  if (!a) fail("Agendamento não encontrado.", 404);
  const services = (
    await d.query(
      "SELECT service_id FROM appointment_services WHERE appointment_id=$1",
      [appointmentId],
    )
  ).rows;
  return {
    slots: await availability(
      d,
      date,
      services.map((s) => s.service_id),
      appointmentId,
    ),
  };
}
export async function clientAppointmentAction(
  accountId: string,
  input: unknown,
  db?: Database,
) {
  const p = z
      .object({
        id: z.string().min(1).max(100),
        action: z.enum(["cancel", "reschedule"]),
        start: z.iso.datetime({ offset: true }).optional(),
      })
      .parse(input),
    d = db || (await database());
  await rateLimit(d, "client-appointment:" + accountId, 40);
  return locked(d, async (tx) => {
    await account(tx, accountId);
    if (
      !(
        await tx.query(
          "SELECT id FROM appointments WHERE id=$1 AND client_account_id=$2",
          [p.id, accountId],
        )
      ).rows.length
    )
      fail("Agendamento não encontrado.", 404);
    return changeAppointment(
      tx,
      p.id,
      p.action,
      p,
      "client:" + accountId,
      true,
    );
  });
}
export async function clientProfile(
  accountId: string,
  input: unknown,
  db?: Database,
) {
  const p = customerSchema
      .pick({ name: true, phone: true, email: true, communication: true })
      .extend({ password: z.string().max(128).optional() })
      .parse(input),
    d = db || (await database());
  await rateLimit(d, "client-security:" + accountId, 10);
  const a = await account(d, accountId);
  if (
    a.password_hash &&
    !(await clientPasswordMatches(p.password || "", a.password_hash))
  )
    fail("Confira sua senha atual.", 401);
  try {
    return await locked(d, async (tx) => {
      const fresh = await account(tx, accountId);
      if (fresh.password_hash !== a.password_hash)
        fail("Entre novamente.", 401);
      if (
        p.email &&
        (
          await tx.query(
            "SELECT id FROM client_accounts WHERE lower(email)=lower($1) AND id<>$2 AND deleted_at IS NULL",
            [p.email, accountId],
          )
        ).rows.length
      )
        fail(
          "Este e-mail já está em uso. Escolha outro ou recupere seu acesso.",
          409,
        );
      await tx.query(
        "UPDATE client_accounts SET name=$1,phone=$2,email_verified_at=CASE WHEN email IS NOT DISTINCT FROM $3 THEN email_verified_at ELSE NULL END,email=$3,communication=$4,updated_at=now() WHERE id=$5",
        [p.name, p.phone, p.email || null, p.communication, accountId],
      );
      await audit(
        tx,
        "client.profile_updated",
        accountId,
        "client:" + accountId,
      );
      return { ok: true };
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505")
      fail("Não foi possível usar esses dados de acesso.", 409);
    throw e;
  }
}
export async function clientSecurity(
  accountId: string,
  input: unknown,
  db?: Database,
) {
  const p = z
      .object({
        password: z.string().min(1).max(128),
        newPassword: clientPasswordSchema.optional(),
        operation: z.enum(["password", "recovery", "delete"]),
      })
      .parse(input),
    d = db || (await database());
  await rateLimit(d, "client-security:" + accountId, 10);
  const a = await account(d, accountId);
  if (!(await clientPasswordMatches(p.password, a.password_hash)))
    fail("Confira sua senha atual.", 401);
  if (p.operation === "password" && !p.newPassword)
    fail("Informe a nova senha.");
  const nextHash =
      p.operation === "password"
        ? await clientPasswordHash(p.newPassword!)
        : a.password_hash,
    nextCode = "PH-" + secret();
  return locked(d, async (tx) => {
    const fresh = await account(tx, accountId);
    if (fresh.password_hash !== a.password_hash) fail("Entre novamente.", 401);
    if (p.operation === "delete") {
      if (
        (
          await tx.query(
            "SELECT id FROM appointments WHERE client_account_id=$1 AND status IN ('pending','confirmed')",
            [accountId],
          )
        ).rows.length
      )
        fail("Resolva seus agendamentos em aberto antes de encerrar a conta.");
      await tx.query(
        "UPDATE client_accounts SET name='Conta encerrada',phone=NULL,email=NULL,communication=false,password_hash='disabled',recovery_hash=NULL,deleted_at=now() WHERE id=$1",
        [accountId],
      );
      await tx.query(
        "UPDATE appointments SET booking_contact=$2,token_expires=now() WHERE client_account_id=$1",
        [
          accountId,
          JSON.stringify({
            name: "Cliente anonimizado",
            phone: "removed-" + id(),
            email: "",
            communication: false,
          }),
        ],
      );
      await tx.query(
        "UPDATE notifications SET payload=jsonb_set(payload,'{customer}','\"Cliente anonimizado\"'::jsonb),detail='' WHERE appointment_id IN (SELECT id FROM appointments WHERE client_account_id=$1)",
        [accountId],
      );
      await tx.query(
        "UPDATE notification_events SET payload=jsonb_set(payload,'{customer}','\"Cliente anonimizado\"'::jsonb),detail='' WHERE notification_id IN (SELECT n.id FROM notifications n JOIN appointments a ON a.id=n.appointment_id WHERE a.client_account_id=$1)",
        [accountId],
      );
      await tx.query(
        "DELETE FROM reminder_links WHERE appointment_id IN (SELECT id FROM appointments WHERE client_account_id=$1)",
        [accountId],
      );
      await tx.query(
        "UPDATE outbound_messages SET destination='',body='',payload='{}',status=CASE WHEN status IN ('queued','failed') THEN 'cancelled' ELSE status END WHERE appointment_id IN (SELECT id FROM appointments WHERE client_account_id=$1)",
        [accountId],
      );
      for (const table of ["customer_preferences", "contact_history"]) {
        await tx.query(
          `DELETE FROM ${table} WHERE customer_id IN (SELECT c.id FROM customers c WHERE EXISTS(SELECT 1 FROM appointments a WHERE a.customer_id=c.id AND a.client_account_id=$1) AND NOT EXISTS(SELECT 1 FROM appointments a WHERE a.customer_id=c.id AND a.client_account_id IS DISTINCT FROM $1))`,
          [accountId],
        );
      }
    } else
      await tx.query(
        "UPDATE client_accounts SET password_hash=$1,recovery_hash=$2,updated_at=now() WHERE id=$3",
        [nextHash, hash(nextCode), accountId],
      );
    if (p.operation === "delete")
      await tx.query(
        "UPDATE customers c SET name='Cliente anonimizado',phone='removed-'||c.id,email=NULL,notes='',communication=false WHERE EXISTS(SELECT 1 FROM appointments a WHERE a.customer_id=c.id AND a.client_account_id=$1) AND NOT EXISTS(SELECT 1 FROM appointments a WHERE a.customer_id=c.id AND a.client_account_id IS DISTINCT FROM $1)",
        [accountId],
      );
    await tx.query("DELETE FROM client_sessions WHERE account_id=$1", [
      accountId,
    ]);
    if (p.operation === "delete")
      await tx.query("DELETE FROM google_identities WHERE account_id=$1", [
        accountId,
      ]);
    await audit(tx, "client." + p.operation, accountId, "client:" + accountId);
    return {
      ok: true,
      ...(p.operation === "delete" ? {} : { recoveryCode: nextCode }),
    };
  });
}
