import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { generateKeyPairSync, sign, randomBytes } from "node:crypto";
import * as oidc from "openid-client";
import { exchangeGoogleCode, type GoogleFlow } from "../src/lib/google-auth";
vi.mock("openid-client", async (original) => ({
  ...(await original<typeof import("openid-client")>()),
  discovery: vi.fn(),
}));
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const publicJwk = {
  ...publicKey.export({ format: "jwk" }),
  kid: "fixture-key",
  alg: "RS256",
  use: "sig",
};
let claims: Record<string, unknown>,
  flow: GoogleFlow,
  state: string,
  clientId: string,
  invalidSignature: boolean,
  tokenRequests: number;
const encode = (v: unknown) =>
  Buffer.from(JSON.stringify(v)).toString("base64url");
function token() {
  const content =
    encode({ alg: "RS256", typ: "JWT", kid: "fixture-key" }) +
    "." +
    encode(claims);
  return (
    content +
    "." +
    (invalidSignature
      ? randomBytes(256)
      : sign("RSA-SHA256", Buffer.from(content), privateKey)
    ).toString("base64url")
  );
}
beforeEach(() => {
  clientId = "fixture-" + randomBytes(8).toString("hex");
  state = oidc.randomState();
  invalidSignature = false;
  tokenRequests = 0;
  vi.stubEnv("DATABASE_URL", "postgresql://fixture.invalid/not-used");
  vi.stubEnv("GOOGLE_CLIENT_ID", clientId);
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "fixture-secret-not-a-real-credential");
  flow = {
    intent: "client-login",
    target_id: null,
    session_hash: null,
    nonce: oidc.randomNonce(),
    verifier: oidc.randomPKCECodeVerifier(),
  };
  const now = Math.floor(Date.now() / 1000);
  claims = {
    iss: "https://accounts.google.com",
    aud: clientId,
    sub: "fixture-subject",
    email: "fixture@example.invalid",
    email_verified: true,
    name: "Cliente Fixture",
    nonce: flow.nonce,
    iat: now,
    exp: now + 300,
  };
  const config = new oidc.Configuration(
    {
      issuer: "https://accounts.google.com",
      authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
      token_endpoint: "https://oauth2.googleapis.com/token",
      jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
      id_token_signing_alg_values_supported: ["RS256"],
      response_types_supported: ["code"],
    },
    clientId,
    "fixture-secret-not-a-real-credential",
    oidc.ClientSecretPost("fixture-secret-not-a-real-credential"),
  );
  oidc.enableNonRepudiationChecks(config);
  config[oidc.customFetch] = async (input, init) => {
    const url = String(input);
    if (url === "https://oauth2.googleapis.com/token") {
      tokenRequests++;
      const body = new URLSearchParams(String(init?.body));
      expect(body.get("code_verifier")).toBe(flow.verifier);
      expect(body.get("client_id")).toBe(clientId);
      return Response.json({
        access_token: "fixture-access-token",
        token_type: "Bearer",
        expires_in: 300,
        id_token: token(),
      });
    }
    if (url === "https://www.googleapis.com/oauth2/v3/certs")
      return Response.json({ keys: [publicJwk] });
    throw Error("Unexpected network access in OIDC fixture: " + url);
  };
  vi.mocked(oidc.discovery).mockResolvedValue(config);
});
afterEach(() => vi.unstubAllEnvs());
const callback = () =>
  new URL(
    "http://127.0.0.1:3000/api/auth/google/callback?code=fixture-code&state=" +
      state,
  );
it("openid-client verifica um ID token RSA assinado, nonce, audience e PKCE", async () => {
  const identity = await exchangeGoogleCode(callback(), flow, state);
  expect(identity).toMatchObject({
    sub: "fixture-subject",
    email: "fixture@example.invalid",
    email_verified: true,
  });
  expect(tokenRequests).toBe(1);
});
it("state incorreto é recusado antes da troca de código", async () => {
  await expect(
    exchangeGoogleCode(callback(), flow, "wrong-state"),
  ).rejects.toThrow();
  expect(tokenRequests).toBe(0);
});
it("nonce incorreto é recusado pela biblioteca", async () => {
  claims.nonce = "wrong-nonce";
  await expect(exchangeGoogleCode(callback(), flow, state)).rejects.toThrow();
});
it("assinatura JWT adulterada é recusada pela biblioteca", async () => {
  invalidSignature = true;
  await expect(exchangeGoogleCode(callback(), flow, state)).rejects.toThrow();
});
it("token expirado e audience diferente são recusados", async () => {
  claims.exp = Math.floor(Date.now() / 1000) - 3600;
  await expect(exchangeGoogleCode(callback(), flow, state)).rejects.toThrow();
  claims.exp = Math.floor(Date.now() / 1000) + 300;
  claims.aud = "another-client";
  await expect(exchangeGoogleCode(callback(), flow, state)).rejects.toThrow();
});
it("e-mail não verificado não é aceito mesmo com um token corretamente assinado", async () => {
  claims.email_verified = false;
  await expect(exchangeGoogleCode(callback(), flow, state)).rejects.toThrow(
    "não confirmou",
  );
});
