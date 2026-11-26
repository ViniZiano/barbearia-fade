import type { Query, Database } from "./db";
import { hash, secret, fail } from "./security";
export type Audience = "admin" | "client";
export const ADMIN_COOKIE = "ph_session";
export const CLIENT_AUTH_COOKIE = "ph_client_session";
function setting(name: string, fallback: number, min: number, max: number) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= min && value <= max
    ? value
    : fallback;
}
export function sessionSeconds(audience: Audience) {
  return audience === "admin"
    ? setting("AUTH_SESSION_HOURS", 12, 1, 24) * 3600
    : setting("CLIENT_SESSION_DAYS", 7, 1, 30) * 86400;
}
function absoluteSeconds(audience: Audience) {
  return Math.max(
    sessionSeconds(audience),
    audience === "admin"
      ? setting("AUTH_SESSION_MAX_HOURS", 24, 1, 168) * 3600
      : setting("CLIENT_SESSION_MAX_DAYS", 30, 1, 90) * 86400,
  );
}
export async function issueSession(
  tx: Query,
  audience: Audience,
  targetId: string,
  previous?: string,
) {
  const table = audience === "admin" ? "sessions" : "client_sessions";
  const column = audience === "admin" ? "user_id" : "account_id";
  const target = (
    await tx.query(
      audience === "admin"
        ? "SELECT id FROM users WHERE id=$1 AND role='admin'"
        : "SELECT id FROM client_accounts WHERE id=$1 AND deleted_at IS NULL",
      [targetId],
    )
  ).rows[0];
  if (!target) fail("Acesso não autorizado.", 403);
  if (previous)
    await tx.query(`DELETE FROM ${table} WHERE id=$1`, [hash(previous)]);
  const token = secret();
  await tx.query(
    `INSERT INTO ${table}(id,${column},expires_at,absolute_expires_at) VALUES($1,$2,now()+($3 * interval '1 second'),now()+($4 * interval '1 second'))`,
    [
      hash(token),
      targetId,
      sessionSeconds(audience),
      absoluteSeconds(audience),
    ],
  );
  return token;
}
export async function renewSessions(
  db: Database,
  tokens: { admin?: string; client?: string },
) {
  return db.transaction(async (tx) => {
    const result: { audience: Audience; token: string; seconds: number }[] = [];
    for (const audience of ["admin", "client"] as const) {
      const token = tokens[audience];
      if (!token || token.length > 100) continue;
      const admin = audience === "admin",
        table = admin ? "sessions" : "client_sessions";
      const seconds = sessionSeconds(audience);
      const rows = (
        await tx.query(
          `UPDATE ${table} s SET expires_at=LEAST(now()+($2 * interval '1 second'),s.absolute_expires_at) WHERE s.id=$1 AND s.expires_at>now() AND s.absolute_expires_at>now() AND EXISTS (${admin ? "SELECT 1 FROM users u WHERE u.id=s.user_id AND u.role='admin'" : "SELECT 1 FROM client_accounts a WHERE a.id=s.account_id AND a.deleted_at IS NULL"}) RETURNING EXTRACT(EPOCH FROM (expires_at-now()))::integer AS remaining`,
          [hash(token), seconds],
        )
      ).rows;
      if (rows.length)
        result.push({ audience, token, seconds: rows[0].remaining });
    }
    return result;
  });
}
