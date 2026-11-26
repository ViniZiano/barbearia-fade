import { z } from "zod";
import { database, locked, type Database } from "./db";
import { clientSignupSchema } from "./client-schemas";
import { clientPasswordHash } from "./client-password";
import { audit, fail, hash, id, rateLimit, secret } from "./security";
import { authOrigin, recoveryConfigured } from "./auth-config";
import { deliverRecovery, type MailSender } from "./password-recovery";
import { issueSession } from "./session-policy";

export const signupMessage =
  "Confira seu e-mail para continuar. Se esses dados já pertencerem a uma conta, entre ou recupere seu acesso.";

// Accounts and sessions are created only after possession of the e-mail is proven.
export async function requestClientSignup(
  input: unknown,
  db: Database,
  send: MailSender = deliverRecovery,
  schedule?: (delivery: () => Promise<void>) => void,
) {
  const p = clientSignupSchema.parse(input);
  await rateLimit(db, "signup-global", 60);
  await rateLimit(db, "signup-email:" + hash(p.email), 5);
  await rateLimit(db, "signup-phone:" + hash(p.phone), 5);
  if (send === deliverRecovery && !recoveryConfigured())
    fail(
      "O cadastro por e-mail aguarda a configuração do envio de confirmação. Tente novamente mais tarde.",
      503,
    );
  const password = await clientPasswordHash(p.password);
  const token = secret();
  const created = await locked(db, async (tx) => {
    await tx.query("DELETE FROM client_signups WHERE expires_at<=now()");
    const existing = await tx.query(
      "SELECT id FROM client_accounts WHERE (lower(email)=$1 AND deleted_at IS NULL) OR phone=$2",
      [p.email, p.phone],
    );
    if (existing.rows.length) return false;
    // Keep prior requests alive: an unauthenticated resend must not invalidate a legitimate link.
    await tx.query(
      "INSERT INTO client_signups(token_hash,name,email,phone,password_hash,claim_hash) VALUES($1,$2,$3,$4,$5,$6)",
      [
        hash(token),
        p.name,
        p.email,
        p.phone,
        password,
        p.claimToken ? hash(p.claimToken) : null,
      ],
    );
    return true;
  });
  if (created) {
    const delivery = async () => {
      try {
        await send({
          to: p.email,
          subject: "Confirme seu e-mail · Fade",
          text: `Para criar sua conta, abra o link em até 30 minutos:\n${authOrigin()}/cliente/verificar?token=${encodeURIComponent(token)}\n\nSe você não pediu este cadastro, ignore a mensagem. Nenhuma reserva foi criada.`,
        });
      } catch {
        await db.query("DELETE FROM client_signups WHERE token_hash=$1", [
          hash(token),
        ]);
        console.error("AUTH_SIGNUP_DELIVERY_FAILED");
      }
    };
    if (schedule) schedule(delivery);
    else await delivery();
  }
  return { ok: true, verificationRequired: true, message: signupMessage };
}

export async function verifyClientSignup(
  input: unknown,
  previous?: string,
  db?: Database,
) {
  const p = z.object({ token: z.string().min(32).max(100) }).parse(input);
  const d = db || (await database());
  await rateLimit(d, "signup-verification-global", 150);
  return locked(d, async (tx) => {
    const s = (
      await tx.query(
        "SELECT * FROM client_signups WHERE token_hash=$1 AND expires_at>now() FOR UPDATE",
        [hash(p.token)],
      )
    ).rows[0];
    if (!s)
      fail(
        "Este link expirou ou já foi usado. Faça o cadastro novamente para receber outro.",
        400,
      );
    const existing = await tx.query(
      "SELECT id FROM client_accounts WHERE (lower(email)=$1 AND deleted_at IS NULL) OR phone=$2",
      [s.email, s.phone],
    );
    if (existing.rows.length)
      fail(
        "Já existe uma conta com esses dados. Entre ou recupere seu acesso.",
        409,
      );
    const aid = id();
    await tx.query(
      "INSERT INTO client_accounts(id,name,email,phone,password_hash,email_verified_at) VALUES($1,$2,$3,$4,$5,now())",
      [aid, s.name, s.email, s.phone, s.password_hash],
    );
    if (s.claim_hash) {
      // Only the personal reservation capability presented during signup authorizes association.
      await tx.query(
        "UPDATE appointments SET client_account_id=$1 WHERE token_hash=$2 AND token_expires>now() AND client_account_id IS NULL",
        [aid, s.claim_hash],
      );
    }
    await tx.query("DELETE FROM client_signups WHERE email=$1 OR phone=$2", [
      s.email,
      s.phone,
    ]);
    const token = await issueSession(tx, "client", aid, previous);
    await audit(tx, "client.email_verified", aid, "client:" + aid);
    return { ok: true, token };
  });
}
