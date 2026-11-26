import {
  randomBytes,
  createHash,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { Query } from "./db";
export class DomainError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function fail(message: string, status = 400): never {
  throw new DomainError(message, status);
}
export const id = () => randomBytes(16).toString("hex");
export const secret = () => randomBytes(32).toString("base64url");
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function verifyPassword(password: string, stored: string) {
  const [salt, key] = stored.split(":");
  if (!salt || !key) return false;
  const a = Buffer.from(key, "hex"),
    b = scryptSync(password, salt, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function audit(
  tx: Query,
  action: string,
  entity: string,
  actor: string,
  detail: unknown = {},
) {
  await tx.query(
    "INSERT INTO audit_logs(id,action,entity_id,actor,detail) VALUES($1,$2,$3,$4,$5)",
    [id(), action, entity, actor, JSON.stringify(detail)],
  );
}
export async function rateLimit(tx: Query, key: string, max = 10) {
  const r = await tx.query(
    "INSERT INTO rate_limits(key,attempts,expires_at) VALUES($1,1,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN rate_limits.expires_at<now() THEN 1 ELSE rate_limits.attempts+1 END, expires_at=CASE WHEN rate_limits.expires_at<now() THEN now()+interval '15 minutes' ELSE rate_limits.expires_at END RETURNING attempts",
    [hash(key)],
  );
  if (r.rows[0].attempts > max)
    fail("Muitas tentativas. Aguarde 15 minutos.", 429);
}
