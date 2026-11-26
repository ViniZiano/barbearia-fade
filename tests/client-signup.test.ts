import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { createDatabase, type Database } from "../src/lib/db";
import {
  requestClientSignup,
  verifyClientSignup,
} from "../src/lib/client-signup";
import { clientSession, loginClient } from "../src/lib/client-accounts";
import { hash } from "../src/lib/security";
import { clientPasswordMatches } from "../src/lib/client-password";
import { parseBookingDraft } from "../src/lib/booking-draft";
import { book } from "../src/lib/service";
import { availability } from "../src/lib/availability";
import { addDay, dayKey } from "../src/lib/time";
import { randomUUID } from "node:crypto";
import {
  requestPasswordReset,
  resetPassword,
} from "../src/lib/password-recovery";
let db: Database,
  seq = 0;
const password = "Minha senha para cadastro 2026";
beforeAll(async () => {
  db = await createDatabase("memory://");
});
afterAll(async () => {
  await db.close();
});
function data() {
  const n = ++seq;
  return {
    name: "Cliente Cadastro",
    email: `signup-${n}@example.invalid`,
    phone: "819" + String(n).padStart(8, "0"),
    password,
  };
}
async function signup(p = data()) {
  let text = "";
  const result = await requestClientSignup(p, db, async (m) => {
    text = m.text;
  });
  const token = new URL(text.match(/https?:\/\/\S+/)![0]).searchParams.get(
    "token",
  )!;
  return { p, token, result };
}
it("requires all four fields, rejects bots and never enables fake mail delivery", async () => {
  const p = data();
  for (const invalid of [
    { ...p, email: "" },
    { ...p, phone: "123" },
    { ...p, password: "curta" },
    { ...p, website: "bot.invalid" },
  ])
    await expect(
      requestClientSignup(invalid, db, async () => {}),
    ).rejects.toThrow();
  await expect(requestClientSignup(p, db)).rejects.toThrow(/configura/);
});
it("stores only token/password hashes; no account, session, appointment or payment before proof", async () => {
  const { p, token, result } = await signup();
  expect(result.verificationRequired).toBe(true);
  expect(result).not.toHaveProperty("token");
  const s = (
    await db.query("SELECT * FROM client_signups WHERE token_hash=$1", [
      hash(token),
    ])
  ).rows[0];
  expect(s.password_hash).not.toBe(password);
  expect(await clientPasswordMatches(password, s.password_hash)).toBe(true);
  for (const table of [
    "client_accounts",
    "client_sessions",
    "appointments",
    "payments",
    "users",
  ])
    expect((await db.query(`SELECT * FROM ${table}`)).rows).toHaveLength(0);
  await expect(
    loginClient({ email: p.email, password }, undefined, db),
  ).rejects.toThrow();
});
it("proves email, creates only a client, issues one-use session and supports subsequent email/phone login", async () => {
  const { p, token } = await signup();
  const result = await verifyClientSignup({ token }, undefined, db);
  const account = await clientSession(result.token, db);
  expect(account?.email).toBe(p.email);
  expect(
    (
      await db.query(
        "SELECT email_verified_at FROM client_accounts WHERE id=$1",
        [account!.id],
      )
    ).rows[0].email_verified_at,
  ).toBeTruthy();
  expect((await db.query("SELECT * FROM users")).rows).toHaveLength(0);
  await expect(verifyClientSignup({ token }, undefined, db)).rejects.toThrow();
  expect(
    (await loginClient({ email: p.email, password }, undefined, db)).account.id,
  ).toBe(account!.id);
  expect(
    (await loginClient({ phone: p.phone, password }, undefined, db)).account.id,
  ).toBe(account!.id);
});
it("rejects expired/forged tokens and serializes concurrent confirmation without duplicate accounts", async () => {
  const expired = await signup();
  await db.query(
    "UPDATE client_signups SET expires_at=now()-interval '1 second' WHERE token_hash=$1",
    [hash(expired.token)],
  );
  await expect(
    verifyClientSignup({ token: expired.token }, undefined, db),
  ).rejects.toThrow();
  await expect(
    verifyClientSignup({ token: "x".repeat(43) }, undefined, db),
  ).rejects.toThrow();
  const next = await signup();
  const results = await Promise.allSettled([
    verifyClientSignup({ token: next.token }, undefined, db),
    verifyClientSignup({ token: next.token }, undefined, db),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(
    (
      await db.query("SELECT id FROM client_accounts WHERE email=$1", [
        next.p.email,
      ])
    ).rows,
  ).toHaveLength(1);
});
it("prevents duplicate contacts and keeps prior verification links valid on resend", async () => {
  const p = data(),
    first = await signup(p),
    second = await signup(p);
  await verifyClientSignup({ token: first.token }, undefined, db);
  await expect(
    verifyClientSignup({ token: second.token }, undefined, db),
  ).rejects.toThrow();
  const send = vi.fn(async () => {});
  expect((await requestClientSignup(p, db, send)).message).toBe(
    first.result.message,
  );
  expect(send).not.toHaveBeenCalled();
  const withSamePhone = { ...data(), phone: p.phone };
  await requestClientSignup(withSamePhone, db, send);
  expect(send).not.toHaveBeenCalled();
});
it("delivery failures invalidate their own tokens; rate limits include unsuccessful requests", async () => {
  const p = data(),
    log = vi.spyOn(console, "error").mockImplementation(() => {});
  await requestClientSignup(p, db, async () => {
    throw Error("offline");
  });
  expect(
    (
      await db.query("SELECT token_hash FROM client_signups WHERE email=$1", [
        p.email,
      ])
    ).rows,
  ).toHaveLength(0);
  expect(log).toHaveBeenCalledWith("AUTH_SIGNUP_DELIVERY_FAILED");
  log.mockRestore();
  for (let n = 0; n < 4; n++) await requestClientSignup(p, db, async () => {});
  await expect(requestClientSignup(p, db, async () => {})).rejects.toThrow(
    /tentativas/,
  );
});
it("verified clients can recover access using a real one-use email token", async () => {
  const s = await signup(),
    original = await verifyClientSignup({ token: s.token }, undefined, db);
  let text = "";
  await requestPasswordReset(
    { audience: "client", email: s.p.email },
    db,
    async (m) => {
      text = m.text;
    },
  );
  const token = new URL(text.match(/https?:\/\/\S+/)![0]).searchParams.get(
    "token",
  )!;
  await resetPassword(
    { audience: "client", token, password: "Nova senha para cliente 2026" },
    db,
  );
  expect(await clientSession(original.token, db)).toBeNull();
  expect(
    (
      await loginClient(
        { email: s.p.email, password: "Nova senha para cliente 2026" },
        undefined,
        db,
      )
    ).account.email,
  ).toBe(s.p.email);
});
it("validates the resume selection and expires it without accepting personal data as identity", () => {
  const now = Date.now(),
    draft = {
      services: ["corte"],
      date: "2026-11-20",
      start: "2026-11-20T12:00:00Z",
      key: "f803fd03-11c0-4d9e-b12a-337561ccbe2a",
      expires: now + 60000,
    };
  expect(parseBookingDraft(draft, now)).toEqual(draft);
  expect(parseBookingDraft({ ...draft, expires: now - 1 }, now)).toBeNull();
  expect(parseBookingDraft({ ...draft, start: "invalid" }, now)).toBeNull();
  expect(parseBookingDraft({ ...draft, services: [] }, now)).toBeNull();
});

it("signup never links historical reservations by phone; an explicit personal capability can link only its reservation", async () => {
  await db.query(
    "INSERT INTO users(id,name,email,password_hash) VALUES('ph-test','PH','ph@example.invalid','disabled')",
  );
  await db.query(
    "INSERT INTO services(id,name,price,duration,preparation) VALUES('signup-cut','Corte',4500,30,5)",
  );
  let date = addDay(dayKey(new Date(), "America/Recife"), 4);
  let slots = await availability(db, date, ["signup-cut"]);
  while (!slots.length) {
    date = addDay(date, 1);
    slots = await availability(db, date, ["signup-cut"]);
  }
  const first = data(),
    second = data();
  const old = await book(
    {
      ...first,
      serviceIds: ["signup-cut"],
      start: slots[0],
      key: randomUUID(),
    },
    "visitor",
    db,
  );
  const explicit = await book(
    {
      ...second,
      serviceIds: ["signup-cut"],
      start: slots[5],
      key: randomUUID(),
    },
    "visitor",
    db,
  );
  const a = await signup(first);
  await verifyClientSignup({ token: a.token }, undefined, db);
  expect(
    (
      await db.query("SELECT client_account_id FROM appointments WHERE id=$1", [
        old.id,
      ])
    ).rows[0].client_account_id,
  ).toBeNull();
  const b = await signup({
    ...second,
    claimToken: explicit.token,
  } as ReturnType<typeof data>);
  const verified = await verifyClientSignup({ token: b.token }, undefined, db);
  const owner = await clientSession(verified.token, db);
  expect(
    (
      await db.query("SELECT client_account_id FROM appointments WHERE id=$1", [
        explicit.id,
      ])
    ).rows[0].client_account_id,
  ).toBe(owner!.id);
  expect((await db.query("SELECT * FROM appointments")).rows).toHaveLength(2);
  expect((await db.query("SELECT * FROM payments")).rows).toHaveLength(0);
});
