import { NextRequest, NextResponse, after } from "next/server";
import { ZodError, z } from "zod";
import { database, locked } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { clientSession } from "@/lib/client-accounts";
import {
  authOrigin,
  publicAuthConfig,
  googleConfigured,
  recoveryConfigured,
} from "@/lib/auth-config";
import {
  ADMIN_COOKIE,
  CLIENT_AUTH_COOKIE,
  sessionSeconds,
  renewSessions,
  issueSession,
  type Audience,
} from "@/lib/session-policy";
import {
  DomainError,
  fail,
  rateLimit,
  verifyPassword,
  hash,
  audit,
  secret,
} from "@/lib/security";
import {
  clientPasswordMatches,
  clientPasswordHash,
} from "@/lib/client-password";
import {
  beginGoogleFlow,
  consumeGoogleFlow,
  exchangeGoogleCode,
  resolveGoogleIdentity,
  GOOGLE_FLOW_COOKIE,
  type GoogleIntent,
} from "@/lib/google-auth";
import { requestPasswordReset, resetPassword } from "@/lib/password-recovery";
import { phoneSchema } from "@/lib/schemas";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge,
});
function cookie(
  response: NextResponse,
  audience: Audience,
  token: string,
  seconds = sessionSeconds(audience),
) {
  response.cookies.set(
    audience === "admin" ? ADMIN_COOKIE : CLIENT_AUTH_COOKIE,
    token,
    cookieOptions(seconds),
  );
}
function json(value: unknown, status = 200) {
  return NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
async function handler(req: NextRequest) {
  const action = req.nextUrl.pathname.replace("/api/auth/", "");
  if (req.method === "GET" && action === "config")
    return json(publicAuthConfig());
  if (req.method === "GET" && action === "google/callback") {
    let audience: Audience = "admin";
    try {
      const db = await database(),
        state = req.nextUrl.searchParams.get("state") || "";
      const flow = await consumeGoogleFlow(
        state,
        req.cookies.get(GOOGLE_FLOW_COOKIE)?.value,
        db,
      );
      audience = flow.intent.startsWith("client-") ? "client" : "admin";
      if (!googleConfigured()) fail("Google indisponível.", 503);
      const callback = new URL("/api/auth/google/callback", authOrigin());
      callback.search = req.nextUrl.search;
      const claims = await exchangeGoogleCode(callback, flow, state);
      const result = await resolveGoogleIdentity(
        claims,
        flow,
        req.cookies.get(
          audience === "admin" ? ADMIN_COOKIE : CLIENT_AUTH_COOKIE,
        )?.value,
        db,
      );
      const response = NextResponse.redirect(
        new URL(result.redirect, authOrigin()),
        303,
      );
      response.headers.set("Cache-Control", "no-store");
      response.headers.set("Referrer-Policy", "no-referrer");
      cookie(response, result.audience, result.token);
      response.cookies.delete(GOOGLE_FLOW_COOKIE);
      return response;
    } catch (e) {
      const code =
        e instanceof DomainError && e.status === 403
          ? "not_authorized"
          : e instanceof DomainError && e.status === 409
            ? "link_required"
            : req.nextUrl.searchParams.get("error") === "access_denied"
              ? "cancelled"
              : "failed";
      const response = NextResponse.redirect(
        new URL(
          (audience === "admin" ? "/admin/login" : "/cliente") +
            "?auth_error=" +
            code,
          authOrigin(),
        ),
        303,
      );
      response.cookies.delete(GOOGLE_FLOW_COOKIE);
      response.headers.set("Cache-Control", "no-store");
      response.headers.set("Referrer-Policy", "no-referrer");
      return response;
    }
  }
  try {
    const db = await database();
    if (req.method === "GET" && action === "google/status") {
      const audience =
        req.nextUrl.searchParams.get("audience") === "client"
          ? "client"
          : "admin";
      const owner =
        audience === "admin"
          ? await currentUser()
          : await clientSession(req.cookies.get(CLIENT_AUTH_COOKIE)?.value, db);
      if (
        !owner ||
        (audience === "admin" && (!("role" in owner) || owner.role !== "admin"))
      )
        fail("Entre na sua conta.", 401);
      const linked = (
        await db.query(
          audience === "admin"
            ? "SELECT email FROM google_identities WHERE user_id=$1"
            : "SELECT email FROM google_identities WHERE account_id=$1",
          [owner.id],
        )
      ).rows[0];
      return json({
        ...publicAuthConfig(),
        linked: !!linked,
        email: linked?.email || null,
        hasPassword: audience === "admin" || owner.hasPassword !== false,
      });
    }
    if (req.method !== "POST") fail("Recurso não encontrado.", 404);
    if (req.headers.get("origin") !== authOrigin())
      fail("Origem não permitida.", 403);
    if (!req.headers.get("content-type")?.includes("application/json"))
      fail("Formato inválido.", 415);
    const text = await req.text();
    if (text.length > 10000) fail("Requisição muito grande.", 413);
    let p: any;
    try {
      p = JSON.parse(text);
    } catch {
      fail("Dados inválidos.", 400);
    }
    if (action === "google/start") {
      const input = z
        .object({
          audience: z.enum(["admin", "client"]),
          operation: z.enum(["login", "link"]).default("login"),
          password: z.string().max(200).optional(),
        })
        .parse(p);
      if (!googleConfigured())
        fail("O acesso com Google está pendente de configuração.", 503);
      await rateLimit(db, "google-start-global", 200);
      const intent: GoogleIntent = `${input.audience}-${input.operation}`;
      let binding: { targetId: string; sessionToken: string } | undefined;
      if (input.operation === "link") {
        const sessionToken = req.cookies.get(
          input.audience === "admin" ? ADMIN_COOKIE : CLIENT_AUTH_COOKIE,
        )?.value;
        const owner =
          input.audience === "admin"
            ? await currentUser()
            : await clientSession(sessionToken, db);
        if (
          !owner ||
          !sessionToken ||
          (input.audience === "admin" &&
            (!("role" in owner) ||
              owner.role !== "admin" ||
              owner.id === "demo"))
        )
          fail("Entre na sua conta para vincular o Google.", 401);
        await rateLimit(
          db,
          "google-link:" + input.audience + ":" + owner.id,
          8,
        );
        const row = (
          await db.query(
            input.audience === "admin"
              ? "SELECT password_hash FROM users WHERE id=$1"
              : "SELECT password_hash FROM client_accounts WHERE id=$1",
            [owner.id],
          )
        ).rows[0];
        const valid =
          input.audience === "admin"
            ? verifyPassword(input.password || "", row.password_hash)
            : await clientPasswordMatches(
                input.password || "",
                row.password_hash,
              );
        if (!valid)
          fail("Confira sua senha atual antes de vincular o Google.", 401);
        binding = { targetId: owner.id, sessionToken };
      }
      const started = await beginGoogleFlow(intent, binding, db);
      const response = json({ url: started.url });
      response.cookies.set(
        GOOGLE_FLOW_COOKIE,
        started.browser,
        cookieOptions(600),
      );
      return response;
    }
    if (action === "password/request") {
      if (!recoveryConfigured())
        return json({
          ok: true,
          enabled: false,
          message:
            "A recuperação por e-mail ainda não está configurada. Entre em contato com o responsável pela barbearia.",
        });
      return json(
        await requestPasswordReset(p, db, undefined, (delivery) =>
          after(delivery),
        ),
      );
    }
    if (action === "password/reset") {
      const result = await resetPassword(p, db),
        response = json(result);
      response.cookies.delete(
        p.audience === "client" ? CLIENT_AUTH_COOKIE : ADMIN_COOKIE,
      );
      return response;
    }
    if (action === "session/refresh") {
      const sessions = await renewSessions(db, {
        admin: req.cookies.get(ADMIN_COOKIE)?.value,
        client: req.cookies.get(CLIENT_AUTH_COOKIE)?.value,
      });
      const response = json({ ok: true, renewed: sessions.length > 0 });
      for (const s of sessions)
        cookie(response, s.audience, s.token, s.seconds);
      return response;
    }
    if (action === "client/complete") {
      const token = req.cookies.get(CLIENT_AUTH_COOKIE)?.value,
        owner = await clientSession(token, db);
      if (!owner) fail("Entre novamente.", 401);
      const input = z.object({ phone: phoneSchema }).parse(p);
      const result = await locked(db, async (tx) => {
        const linked = (
          await tx.query(
            "SELECT id FROM google_identities WHERE account_id=$1",
            [owner.id],
          )
        ).rows[0];
        if (!linked || owner.phone)
          fail("Atualize seus dados em Meu perfil.", 409);
        const used = (
          await tx.query(
            "SELECT id FROM client_accounts WHERE phone=$1 AND deleted_at IS NULL",
            [input.phone],
          )
        ).rows[0];
        if (used)
          fail(
            "Este WhatsApp já possui uma conta. Entre pelo acesso original para vincular o Google.",
            409,
          );
        const updated = await tx.query(
          "UPDATE client_accounts SET phone=$1,updated_at=now() WHERE id=$2 AND phone IS NULL RETURNING id",
          [input.phone, owner.id],
        );
        if (!updated.rows.length)
          fail("Seu perfil já foi atualizado. Recarregue a página.", 409);
        await audit(
          tx,
          "client.google_profile_completed",
          owner.id,
          "client:" + owner.id,
        );
        return { ok: true };
      });
      return json(result);
    }
    if (action === "client/password") {
      const previous = req.cookies.get(CLIENT_AUTH_COOKIE)?.value,
        owner = await clientSession(previous, db);
      if (!owner) fail("Entre novamente.", 401);
      const input = z
        .object({ password: z.string().min(12).max(128) })
        .parse(p);
      await rateLimit(db, "client-set-password:" + owner.id, 5);
      const nextHash = await clientPasswordHash(input.password),
        recoveryCode = "PH-" + secret();
      const token = await locked(db, async (tx) => {
        const recent = (
          await tx.query(
            "SELECT s.id FROM client_sessions s JOIN google_identities g ON g.account_id=s.account_id JOIN client_accounts a ON a.id=s.account_id WHERE s.id=$1 AND s.account_id=$2 AND s.created_at>now()-interval '15 minutes' AND a.password_hash IS NULL",
            [hash(previous!), owner.id],
          )
        ).rows[0];
        if (!recent)
          fail("Entre novamente com Google para cadastrar uma senha.", 401);
        await tx.query(
          "UPDATE client_accounts SET password_hash=$1,recovery_hash=$2,updated_at=now() WHERE id=$3",
          [nextHash, hash(recoveryCode), owner.id],
        );
        await tx.query("DELETE FROM client_sessions WHERE account_id=$1", [
          owner.id,
        ]);
        await audit(
          tx,
          "client.password_created",
          owner.id,
          "client:" + owner.id,
        );
        return issueSession(tx, "client", owner.id);
      });
      const response = json({ ok: true, recoveryCode });
      cookie(response, "client", token);
      return response;
    }
    fail("Recurso não encontrado.", 404);
  } catch (e) {
    if (e instanceof ZodError)
      return json({ error: e.issues[0]?.message || "Revise os dados." }, 400);
    if (e instanceof DomainError) return json({ error: e.message }, e.status);
    if ((e as { code?: string }).code === "23505")
      return json(
        {
          error: "Estes dados já estão em uso. Entre com sua conta existente.",
        },
        409,
      );
    console.error("AUTH_REQUEST_FAILED");
    return json({ error: "Não foi possível concluir. Tente novamente." }, 500);
  }
}
export { handler as GET, handler as POST };
