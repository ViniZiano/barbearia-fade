import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { createDatabase, type Database } from "../src/lib/db";
import {
  id,
  secret,
  hash,
  passwordHash,
  verifyPassword,
} from "../src/lib/security";
import {
  issueSession,
  renewSessions,
  sessionSeconds,
} from "../src/lib/session-policy";
import {
  requestPasswordReset,
  resetPassword,
  type RecoveryMessage,
} from "../src/lib/password-recovery";
import {
  resolveGoogleIdentity,
  consumeGoogleFlow,
  type GoogleFlow,
  type GoogleIdentity,
} from "../src/lib/google-auth";
import {
  registerClient,
  loginClient,
  clientSession,
  clientProfile,
  clientSecurity,
} from "../src/lib/client-accounts";
import { adminPasswordMatches } from "../src/lib/admin-password";
let db: Database;
const password = "Senha segura para testes 2026";
let sequence = 0;
beforeAll(async () => {
  db = await createDatabase("memory://");
});
afterAll(async () => {
  await db.close();
});
async function admin(role = "admin") {
  const target = id(),
    email = target + "@example.invalid";
  await db.query(
    "INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)",
    [target, "PH teste", email, passwordHash(password), role],
  );
  const token =
    role === "admin" ? await issueSession(db, "admin", target) : secret();
  return { id: target, email, token };
}
async function client(email?: string) {
  return registerClient(
    {
      name: "Cliente teste",
      phone: "819" + String(++sequence).padStart(8, "0"),
      email: email || id() + "@example.invalid",
      password,
    },
    undefined,
    db,
  );
}
function identity(email = id() + "@example.invalid"): GoogleIdentity {
  return { sub: id(), email, email_verified: true, name: "Cliente Google" };
}
function flow(
  intent: GoogleFlow["intent"],
  target?: { id: string; token: string },
): GoogleFlow {
  return {
    intent,
    target_id: target?.id || null,
    session_hash: target ? hash(target.token) : null,
    nonce: secret(),
    verifier: secret(),
  };
}
async function recovery(
  a: { email: string },
  audience: "admin" | "client" = "admin",
) {
  const messages: RecoveryMessage[] = [];
  const response = await requestPasswordReset(
    { audience, email: a.email },
    db,
    async (m) => {
      messages.push(m);
    },
  );
  const url = messages[0]?.text.match(/http[^\s]+/)?.[0];
  return {
    response,
    messages,
    token: url ? new URL(url).searchParams.get("token")! : "",
  };
}
it("preserva hashes administrativos existentes e não autentica senha incorreta ou usuário inexistente", async () => {
  const stored = passwordHash(password);
  expect(adminPasswordMatches(password, stored)).toBe(true);
  expect(adminPasswordMatches("senha errada", stored)).toBe(false);
  expect(adminPasswordMatches(password)).toBe(false);
  const a = await admin();
  expect(
    await db.query("SELECT id FROM sessions WHERE id=$1", [hash(a.token)]),
  ).toMatchObject({ rows: [{ id: hash(a.token) }] });
});
it("cliente entra por WhatsApp e por e-mail sem receber sessão administrativa", async () => {
  const c = await client();
  const byEmail = await loginClient(
    { email: c.account.email.toUpperCase(), password },
    undefined,
    db,
  );
  const byPhone = await loginClient(
    { phone: c.account.phone, password },
    undefined,
    db,
  );
  expect((await clientSession(byEmail.token, db))?.id).toBe(c.account.id);
  expect(byPhone.account.id).toBe(c.account.id);
  expect(
    (
      await db.query("SELECT id FROM sessions WHERE id=$1", [
        hash(byEmail.token),
      ])
    ).rows,
  ).toHaveLength(0);
  await expect(
    loginClient({ email: c.account.email, password: "errada" }, undefined, db),
  ).rejects.toThrow("Não foi possível entrar");
});
it("e-mail duplicado entre clientes exige o acesso original e não escolhe uma conta arbitrária", async () => {
  const email = id() + "@example.invalid";
  await client(email);
  await client(email);
  await expect(loginClient({ email, password }, undefined, db)).rejects.toThrow(
    "Não foi possível entrar",
  );
  const result = await recovery({ email }, "client");
  expect(result.messages).toHaveLength(0);
});
it("recuperação tem resposta genérica, token só em e-mail, armazenamento com hash e uso único", async () => {
  const a = await admin(),
    r = await recovery(a);
  expect(r.token.length).toBeGreaterThan(32);
  expect(JSON.stringify(r.response)).not.toContain(r.token);
  const stored = (
    await db.query(
      "SELECT token_hash FROM password_resets WHERE target_id=$1",
      [a.id],
    )
  ).rows[0];
  expect(stored.token_hash).toBe(hash(r.token));
  expect(
    (await recovery({ email: id() + "@example.invalid" })).response,
  ).toEqual(r.response);
  await expect(
    resetPassword(
      {
        audience: "client",
        token: r.token,
        password: "Outra senha segura 2026",
      },
      db,
    ),
  ).rejects.toThrow();
  await resetPassword(
    { audience: "admin", token: r.token, password: "Outra senha segura 2026" },
    db,
  );
  expect(
    verifyPassword(
      "Outra senha segura 2026",
      (await db.query("SELECT password_hash FROM users WHERE id=$1", [a.id]))
        .rows[0].password_hash,
    ),
  ).toBe(true);
  expect(
    (await db.query("SELECT id FROM sessions WHERE user_id=$1", [a.id])).rows,
  ).toHaveLength(0);
  await expect(
    resetPassword({ audience: "admin", token: r.token, password }, db),
  ).rejects.toThrow("expirou");
});
it("token expirado ou invalidado por alteração de senha não recupera acesso", async () => {
  const a = await admin(),
    r = await recovery(a);
  await db.query(
    "UPDATE password_resets SET expires_at=now()-interval '1 second' WHERE target_id=$1",
    [a.id],
  );
  await expect(
    resetPassword({ audience: "admin", token: r.token, password }, db),
  ).rejects.toThrow();
  const next = await recovery(a);
  await db.query("UPDATE users SET password_hash=$1 WHERE id=$2", [
    passwordHash("mudou antes da recuperação"),
    a.id,
  ]);
  await expect(
    resetPassword({ audience: "admin", token: next.token, password }, db),
  ).rejects.toThrow();
});
it("recuperação de cliente revoga suas sessões sem alterar a conta administrativa", async () => {
  const c = await client(),
    a = await admin(),
    r = await recovery(c.account, "client");
  const resetResult = await resetPassword(
    { audience: "client", token: r.token, password: "Nova senha pessoal 2026" },
    db,
  );
  expect(resetResult.recoveryCode).toMatch(/^PH-/);
  expect(resetResult.recoveryCode).not.toBe(c.recoveryCode);
  expect(
    (
      await db.query("SELECT recovery_hash FROM client_accounts WHERE id=$1", [
        c.account.id,
      ])
    ).rows[0].recovery_hash,
  ).toBe(hash(resetResult.recoveryCode!));
  expect(await clientSession(c.token, db)).toBeNull();
  expect(
    (
      await loginClient(
        { email: c.account.email, password: "Nova senha pessoal 2026" },
        undefined,
        db,
      )
    ).account.id,
  ).toBe(c.account.id);
  expect(
    (await db.query("SELECT id FROM sessions WHERE id=$1", [hash(a.token)]))
      .rows,
  ).toHaveLength(1);
});
it("o envio SMTP é agendado depois da resposta e não participa do tempo de resposta pública", async () => {
  const a = await admin(),
    send = vi.fn(async (_message: RecoveryMessage) => {});
  const jobs: (() => Promise<void>)[] = [];
  const response = await requestPasswordReset(
    { audience: "admin", email: a.email },
    db,
    send,
    (job) => jobs.push(job),
  );
  expect(response.ok).toBe(true);
  expect(send).not.toHaveBeenCalled();
  expect(jobs).toHaveLength(1);
  await jobs[0]();
  expect(send).toHaveBeenCalledOnce();
});
it("encerrar conta cliente remove o vínculo Google e revoga o acesso sem apagar a conta histórica", async () => {
  const c = await client(),
    g = identity(c.account.email);
  const linked = await resolveGoogleIdentity(
    g,
    flow("client-link", { id: c.account.id, token: c.token }),
    c.token,
    db,
  );
  await clientSecurity(c.account.id, { operation: "delete", password }, db);
  expect(await clientSession(linked.token, db)).toBeNull();
  expect(
    (
      await db.query("SELECT id FROM google_identities WHERE account_id=$1", [
        c.account.id,
      ])
    ).rows,
  ).toHaveLength(0);
  expect(
    (
      await db.query("SELECT deleted_at FROM client_accounts WHERE id=$1", [
        c.account.id,
      ])
    ).rows[0].deleted_at,
  ).toBeTruthy();
});
it("falha de entrega não expõe token nem conserva um link de recuperação não entregue", async () => {
  const a = await admin(),
    spy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const result = await requestPasswordReset(
      { audience: "admin", email: a.email },
      db,
      async () => {
        throw Error("SMTP down");
      },
    );
    expect(result.ok).toBe(true);
    expect(
      (
        await db.query(
          "SELECT token_hash FROM password_resets WHERE target_id=$1",
          [a.id],
        )
      ).rows,
    ).toHaveLength(0);
  } finally {
    spy.mockRestore();
  }
});
it("Google não cria administrador e coincidência de e-mail não concede acesso", async () => {
  const a = await admin(),
    g = identity(a.email);
  await expect(
    resolveGoogleIdentity(g, flow("admin-login"), undefined, db),
  ).rejects.toThrow("não está autorizada");
  expect(
    (await db.query("SELECT id FROM users WHERE email=$1", [a.email])).rows,
  ).toHaveLength(1);
  expect(
    (
      await db.query("SELECT id FROM google_identities WHERE subject=$1", [
        g.sub,
      ])
    ).rows,
  ).toHaveLength(0);
});
it("vinculação administrativa exige a sessão original e permite login posterior por subject", async () => {
  const a = await admin(),
    g = identity(a.email),
    f = flow("admin-link", a);
  await expect(resolveGoogleIdentity(g, f, secret(), db)).rejects.toThrow(
    "Entre novamente",
  );
  const linked = await resolveGoogleIdentity(g, f, a.token, db);
  expect(linked.targetId).toBe(a.id);
  const login = await resolveGoogleIdentity(
    { ...g, email: "email-alterado@example.invalid" },
    flow("admin-login"),
    undefined,
    db,
  );
  expect(login.targetId).toBe(a.id);
  expect(login.redirect).toBe("/admin");
  await db.query("UPDATE users SET role='staff' WHERE id=$1", [a.id]);
  await expect(
    resolveGoogleIdentity(g, flow("admin-login"), undefined, db),
  ).rejects.toThrow("não autorizado");
});
it("sessão encerrada durante a vinculação é recusada", async () => {
  const a = await admin(),
    g = identity(),
    f = flow("admin-link", a);
  await db.query("DELETE FROM sessions WHERE id=$1", [hash(a.token)]);
  await expect(resolveGoogleIdentity(g, f, a.token, db)).rejects.toThrow(
    "terminou",
  );
});
it("novo cliente Google não tem senha fictícia, não recebe privilégios e precisa completar o WhatsApp", async () => {
  const g = identity(),
    result = await resolveGoogleIdentity(
      g,
      flow("client-login"),
      undefined,
      db,
    );
  const session = await clientSession(result.token, db);
  expect(session).toMatchObject({
    phone: "",
    hasPassword: false,
    email: g.email,
  });
  expect(
    (
      await db.query("SELECT password_hash FROM client_accounts WHERE id=$1", [
        result.targetId,
      ])
    ).rows[0].password_hash,
  ).toBeNull();
  expect(
    (await db.query("SELECT id FROM users WHERE id=$1", [result.targetId]))
      .rows,
  ).toHaveLength(0);
  await expect(
    resolveGoogleIdentity(g, flow("admin-login"), undefined, db),
  ).rejects.toThrow("não está autorizada");
  const repeated = await resolveGoogleIdentity(
    g,
    flow("client-login"),
    result.token,
    db,
  );
  expect(repeated.targetId).toBe(result.targetId);
});
it("cliente existente não é vinculado por e-mail e pode vincular com sessão autenticada explícita", async () => {
  const c = await client(),
    g = identity(c.account.email);
  await expect(
    resolveGoogleIdentity(g, flow("client-login"), undefined, db),
  ).rejects.toThrow("Vincule".toLowerCase());
  const linked = await resolveGoogleIdentity(
    g,
    flow("client-link", { id: c.account.id, token: c.token }),
    c.token,
    db,
  );
  expect(linked.targetId).toBe(c.account.id);
  const other = await client();
  await expect(
    resolveGoogleIdentity(
      g,
      flow("client-link", { id: other.account.id, token: other.token }),
      other.token,
      db,
    ),
  ).rejects.toThrow("outro vínculo");
});
it("Google sem e-mail verificado é recusado antes de qualquer associação", async () => {
  await expect(
    resolveGoogleIdentity(
      { ...identity(), email_verified: false } as unknown as GoogleIdentity,
      flow("client-login"),
      undefined,
      db,
    ),
  ).rejects.toThrow("inválida");
});
it("state é vinculado ao navegador, expira e só pode ser consumido uma vez", async () => {
  const state = secret(),
    browser = secret();
  await db.query(
    "INSERT INTO google_flows(state_hash,browser_hash,nonce,verifier,intent) VALUES($1,$2,'nonce','verifier','client-login')",
    [hash(state), hash(browser)],
  );
  await expect(consumeGoogleFlow(state, secret(), db)).rejects.toThrow(
    "expirou",
  );
  expect((await consumeGoogleFlow(state, browser, db)).intent).toBe(
    "client-login",
  );
  await expect(consumeGoogleFlow(state, browser, db)).rejects.toThrow(
    "expirou",
  );
  await db.query(
    "INSERT INTO google_flows(state_hash,browser_hash,nonce,verifier,intent,expires_at) VALUES($1,$2,'n','v','admin-login',now()-interval '1 second')",
    [hash(state), hash(browser)],
  );
  await expect(consumeGoogleFlow(state, browser, db)).rejects.toThrow(
    "expirou",
  );
});
it("renovação respeita limite absoluto, sessão expirada e permissões atuais", async () => {
  const a = await admin();
  await db.query(
    "UPDATE sessions SET absolute_expires_at=now()+interval '120 seconds' WHERE id=$1",
    [hash(a.token)],
  );
  const result = await renewSessions(db, { admin: a.token });
  expect(result[0].seconds).toBeLessThanOrEqual(120);
  expect(result[0].token).toBe(a.token);
  await db.query(
    "UPDATE sessions SET expires_at=now()-interval '1 second' WHERE id=$1",
    [hash(a.token)],
  );
  expect(await renewSessions(db, { admin: a.token })).toEqual([]);
  expect(await renewSessions(db, { admin: secret() })).toEqual([]);
  expect(sessionSeconds("admin")).toBe(43200);
});
