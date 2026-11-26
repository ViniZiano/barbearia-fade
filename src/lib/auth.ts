import { cookies } from "next/headers";
import { database } from "./db";
import { hash } from "./security";
import type { Row } from "./types";
/**
 * Com JAVA_API_URL definida, o login é emitido e validado pela API Java (backend/): a sessão é consultada em
 * GET /api/me. Sem a variável, tudo segue como antes (sessões no banco do próprio site).
 */
async function currentUserFromJavaApi(token: string): Promise<Row | null> {
  const base = process.env.JAVA_API_URL;
  if (!base || token.length > 2000) return null;
  try {
    const res = await fetch(new URL("/api/me", base), {
      headers: { Cookie: `ph_session=${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      user?: { id: string; name: string; role: string } | null;
    };
    return body.user || null;
  } catch {
    return null;
  }
}
export async function currentUser(): Promise<Row | null> {
  const token = (await cookies()).get("ph_session")?.value;
  if (process.env.JAVA_API_URL)
    return token ? currentUserFromJavaApi(token) : null;
  if (!token || token.length > 100) return null;
  const db = await database();
  return (
    (
      await db.query(
        "SELECT u.id,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND s.expires_at>now()",
        [hash(token)],
      )
    ).rows[0] || null
  );
}
