import * as oidc from "openid-client";
import { database, locked, type Database } from "./db";
import { id, secret, hash, fail, audit } from "./security";
import { issueSession, type Audience } from "./session-policy";
import { authOrigin, googleConfigured } from "./auth-config";

export type GoogleIntent =
  "admin-login" | "admin-link" | "client-login" | "client-link";
export type GoogleFlow = {
  intent: GoogleIntent;
  target_id: string | null;
  session_hash: string | null;
  nonce: string;
  verifier: string;
};
export type GoogleIdentity = {
  sub: string;
  email: string;
  email_verified: true;
  name?: string;
};
export const GOOGLE_FLOW_COOKIE = "ph_google_flow";
let cached: { key: string; value: Promise<oidc.Configuration> } | undefined;
export function googleClient() {
  if (!googleConfigured())
    fail("O acesso com Google ainda não está configurado.", 503);
  const clientId = process.env.GOOGLE_CLIENT_ID!,
    clientSecret = process.env.GOOGLE_CLIENT_SECRET!;
  const key = clientId + "\0" + clientSecret;
  if (!cached || cached.key !== key) {
    const value = oidc.discovery(
      new URL("https://accounts.google.com"),
      clientId,
      clientSecret,
      oidc.ClientSecretPost(clientSecret),
      { execute: [oidc.enableNonRepudiationChecks], timeout: 10 },
    );
    cached = { key, value };
    value.catch(() => {
      if (cached?.value === value) cached = undefined;
    });
  }
  return cached.value;
}
export function googleCallbackUrl() {
  return authOrigin() + "/api/auth/google/callback";
}
export async function beginGoogleFlow(
  intent: GoogleIntent,
  binding?: { targetId: string; sessionToken: string },
  db?: Database,
) {
  const config = await googleClient(),
    d = db || (await database());
  const state = oidc.randomState(),
    nonce = oidc.randomNonce(),
    verifier = oidc.randomPKCECodeVerifier(),
    browser = secret();
  if (intent.endsWith("-link") && !binding)
    fail("Entre novamente para vincular sua conta.", 401);
  await d.query("DELETE FROM google_flows WHERE expires_at<now()");
  await d.query(
    "INSERT INTO google_flows(state_hash,browser_hash,nonce,verifier,intent,target_id,session_hash) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [
      hash(state),
      hash(browser),
      nonce,
      verifier,
      intent,
      binding?.targetId || null,
      binding ? hash(binding.sessionToken) : null,
    ],
  );
  const url = oidc.buildAuthorizationUrl(config, {
    redirect_uri: googleCallbackUrl(),
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return { url: url.href, browser };
}
/** Atomic consumption binds a one-use state to the browser that started it. */
export async function consumeGoogleFlow(
  state: string,
  browser: string | undefined,
  db: Database,
) {
  if (!browser || !state || state.length > 200 || browser.length > 100)
    fail("A tentativa de acesso expirou. Tente novamente.", 400);
  const flow = (
    await db.query(
      "DELETE FROM google_flows WHERE state_hash=$1 AND browser_hash=$2 AND expires_at>now() RETURNING intent,target_id,session_hash,nonce,verifier",
      [hash(state), hash(browser)],
    )
  ).rows[0];
  if (!flow) fail("A tentativa de acesso expirou. Tente novamente.", 400);
  return flow as GoogleFlow;
}
export async function exchangeGoogleCode(
  currentUrl: URL,
  flow: GoogleFlow,
  state: string,
) {
  const config = await googleClient();
  const tokens = await oidc.authorizationCodeGrant(config, currentUrl, {
    pkceCodeVerifier: flow.verifier,
    expectedState: state,
    expectedNonce: flow.nonce,
    idTokenExpected: true,
  });
  const claims = tokens.claims();
  if (
    !claims ||
    typeof claims.sub !== "string" ||
    !claims.sub ||
    claims.sub.length > 255 ||
    claims.email_verified !== true ||
    typeof claims.email !== "string" ||
    claims.email.length > 254 ||
    !claims.email.includes("@")
  )
    fail("O Google não confirmou uma identidade válida.", 401);
  return {
    sub: claims.sub,
    email: claims.email.toLowerCase(),
    email_verified: true as const,
    name: typeof claims.name === "string" ? claims.name : undefined,
  };
}
/** Only called with claims already verified by openid-client, never request JSON. */
export async function resolveGoogleIdentity(
  identity: GoogleIdentity,
  flow: GoogleFlow,
  sessionToken: string | undefined,
  db: Database,
) {
  if (identity.email_verified !== true || !identity.sub || !identity.email)
    fail("Identidade Google inválida.", 401);
  const audience: Audience = flow.intent.startsWith("admin-")
      ? "admin"
      : "client",
    linking = flow.intent.endsWith("-link");
  try {
    return await locked(db, async (tx) => {
      let targetId: string;
      const linked = (
        await tx.query(
          "SELECT user_id,account_id FROM google_identities WHERE subject=$1 AND audience=$2",
          [identity.sub, audience],
        )
      ).rows[0];
      if (linking) {
        if (
          !sessionToken ||
          hash(sessionToken) !== flow.session_hash ||
          !flow.target_id
        )
          fail("Entre novamente antes de vincular o Google.", 401);
        const valid = (
          await tx.query(
            audience === "admin"
              ? "SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND u.id=$2 AND u.role='admin' AND u.id<>'demo' AND s.expires_at>now()"
              : "SELECT a.id FROM client_sessions s JOIN client_accounts a ON a.id=s.account_id WHERE s.id=$1 AND a.id=$2 AND a.deleted_at IS NULL AND s.expires_at>now()",
            [flow.session_hash, flow.target_id],
          )
        ).rows[0];
        if (!valid)
          fail("Sua sessão de vinculação terminou. Entre novamente.", 401);
        targetId = valid.id;
        if (linked && (linked.user_id || linked.account_id) !== targetId)
          fail("Essa conta Google já possui outro vínculo.", 409);
        const existing = (
          await tx.query(
            audience === "admin"
              ? "SELECT subject FROM google_identities WHERE user_id=$1"
              : "SELECT subject FROM google_identities WHERE account_id=$1",
            [targetId],
          )
        ).rows[0];
        if (existing && existing.subject !== identity.sub)
          fail("Já existe uma conta Google vinculada a este acesso.", 409);
        if (!linked)
          await tx.query(
            "INSERT INTO google_identities(id,subject,audience,user_id,account_id,email) VALUES($1,$2,$3,$4,$5,$6)",
            [
              id(),
              identity.sub,
              audience,
              audience === "admin" ? targetId : null,
              audience === "client" ? targetId : null,
              identity.email,
            ],
          );
        await audit(
          tx,
          "auth.google_linked",
          targetId,
          audience + ":" + targetId,
        );
      } else if (linked) {
        targetId = linked.user_id || linked.account_id;
      } else if (audience === "admin") {
        fail(
          "Esta conta Google não está autorizada para o painel. Entre com sua senha e vincule o Google nas configurações.",
          403,
        );
      } else {
        const sameEmail = (
          await tx.query(
            "SELECT id FROM client_accounts WHERE lower(email)=$1 AND deleted_at IS NULL",
            [identity.email],
          )
        ).rows.length;
        if (sameEmail)
          fail(
            "Você já tem uma conta com este e-mail. Entre com sua senha e vincule o Google em Meu perfil.",
            409,
          );
        targetId = id();
        await tx.query(
          "INSERT INTO client_accounts(id,name,phone,email,password_hash,email_verified_at) VALUES($1,$2,NULL,$3,NULL,now())",
          [
            targetId,
            identity.name?.trim().slice(0, 100) || "Cliente",
            identity.email,
          ],
        );
        await tx.query(
          "INSERT INTO google_identities(id,subject,audience,account_id,email) VALUES($1,$2,'client',$3,$4)",
          [id(), identity.sub, targetId, identity.email],
        );
        await audit(
          tx,
          "client.google_registered",
          targetId,
          "client:" + targetId,
        );
      }
      const token = await issueSession(tx, audience, targetId, sessionToken);
      await audit(tx, "auth.google_login", targetId, audience + ":" + targetId);
      return {
        audience,
        token,
        targetId,
        redirect:
          audience === "admin"
            ? linking
              ? "/admin/gestao?area=configuracoes&google=linked"
              : "/admin"
            : "/cliente" + (linking ? "?google=linked" : ""),
      };
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505")
      fail("Esta conta Google já possui um vínculo. Entre novamente.", 409);
    throw e;
  }
}
