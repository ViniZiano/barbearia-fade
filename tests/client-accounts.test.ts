import { beforeAll, afterAll, it, expect } from "vitest";
import { createDatabase, locked, settings, type Database } from "../src/lib/db";
import {
  registerClient,
  loginClient,
  recoverClient,
  clientSession,
  logoutClient,
  clientDashboard,
  claimClientReservation,
  clientAppointmentAction,
  clientSlots,
  clientProfile,
  clientSecurity,
} from "../src/lib/client-accounts";
import { book, reservation, snapshot } from "../src/lib/service";
import { addDay, dayKey, localDate } from "../src/lib/time";
import { id, hash } from "../src/lib/security";
import { clientPasswordMatches } from "../src/lib/client-password";
import { reservationToken } from "../src/lib/client-model";
let db: Database,
  seq = 3,
  phoneSeq = 0;
const password = "Uma senha pessoal 2026";
const nextPhone = () => "819" + String(++phoneSeq).padStart(8, "0");
beforeAll(async () => {
  db = await createDatabase("memory://");
  await db.query(
    "INSERT INTO users(id,name,email,password_hash) VALUES('ph','PH','ph@invalid.local','x')",
  );
  await db.query(
    "INSERT INTO services(id,name,price,duration,preparation) VALUES('cut','Corte',4500,35,5)",
  );
  const s = await settings(db);
  await db.query("UPDATE settings SET value=$1", [
    JSON.stringify({ ...s, closedDays: [], horizon: 365, minNotice: 0 }),
  ]);
});
afterAll(async () => {
  await db.close();
});
const register = (extra = {}) =>
  registerClient(
    {
      name: "Lucas Cliente",
      phone: nextPhone(),
      email: "",
      password,
      ...extra,
    },
    undefined,
    db,
  );
const booking = (phone: string, extra = {}) => ({
  name: "Lucas Cliente",
  phone,
  email: "",
  serviceIds: ["cut"],
  start: localDate(
    addDay(dayKey(), ++seq),
    600,
    "America/Recife",
  ).toISOString(),
  key: id(),
  ...extra,
});
it("cadastro guarda apenas hashes, e-mail é opcional e conhecer telefone não autentica", async () => {
  const a = await register();
  expect(a.recoveryCode).toMatch(/^PH-/);
  const stored = (
    await db.query("SELECT * FROM client_accounts WHERE id=$1", [a.account.id])
  ).rows[0];
  expect(stored.password_hash).not.toContain(password);
  expect(stored.recovery_hash).toBe(hash(a.recoveryCode));
  expect(await clientPasswordMatches(password, stored.password_hash)).toBe(
    true,
  );
  expect((await clientSession(a.token, db))?.id).toBe(a.account.id);
  expect(await clientSession(a.account.phone, db)).toBe(null);
  await expect(
    loginClient(
      { phone: a.account.phone, password: "Outra senha errada" },
      undefined,
      db,
    ),
  ).rejects.toThrow("Não foi possível entrar");
  expect(a.account).not.toHaveProperty("password_hash");
});
it("mesmo telefone não vincula reservas antigas nem permite forjar titularidade no corpo", async () => {
  const phone = nextPhone(),
    guest = await book(
      booking(phone, { name: "Visitante anterior" }),
      "visitor",
      db,
    ),
    a = await register({ phone });
  expect((await clientDashboard(a.account.id, db)).appointments).toEqual([]);
  const forged = await book(
    booking(phone, {
      client_account_id: a.account.id,
      accountId: a.account.id,
    }),
    "visitor",
    db,
  );
  expect((await clientDashboard(a.account.id, db)).appointments).toHaveLength(
    0,
  );
  expect((await reservation(db, guest.token)).customer.name).toBe(
    "Visitante anterior",
  );
  expect(
    (
      await db.query("SELECT client_account_id FROM appointments WHERE id=$1", [
        forged.id,
      ])
    ).rows[0].client_account_id,
  ).toBe(null);
});
it("agendamento autenticado é persistido, tem aviso completo e idempotência isolada por conta", async () => {
  const a = await register(),
    b = await register(),
    input = booking(a.account.phone),
    r = await book(input, "visitor", db, a.account.id);
  await book(input, "visitor", db, a.account.id);
  const data = await clientDashboard(a.account.id, db);
  expect(data.appointments.map((a) => a.id)).toContain(r.id);
  expect(data.appointments[0]).not.toHaveProperty("token_hash");
  expect(data.appointments[0]).not.toHaveProperty("customer_id");
  expect(data.appointments[0]).not.toHaveProperty("notes");
  await expect(book(input, "visitor", db, b.account.id)).rejects.toThrow(
    "outros dados",
  );
  await expect(book(input, "visitor", db)).rejects.toThrow("outros dados");
  const notices = (
    await db.query("SELECT * FROM notifications WHERE appointment_id=$1", [
      r.id,
    ])
  ).rows;
  expect(notices).toHaveLength(1);
  expect(notices[0].payload).toMatchObject({
    customer: input.name,
    services: ["Corte"],
    start: input.start,
    total: 4500,
    status: "pending",
  });
});
it("vínculo exige o segredo daquela reserva; duas contas não podem reivindicar o mesmo atendimento", async () => {
  const a = await register(),
    b = await register(),
    guest = await book(booking(nextPhone()), "visitor", db);
  await expect(
    locked(db, (tx) =>
      claimClientReservation(tx, a.account.id, "x".repeat(43)),
    ),
  ).rejects.toThrow("não pode");
  const results = await Promise.allSettled([
    locked(db, (tx) => claimClientReservation(tx, a.account.id, guest.token)),
    locked(db, (tx) => claimClientReservation(tx, b.account.id, guest.token)),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const own = (await clientDashboard(a.account.id, db)).appointments.length
    ? a
    : b;
  await locked(db, (tx) =>
    claimClientReservation(tx, own.account.id, guest.token),
  );
  expect((await clientDashboard(own.account.id, db)).appointments).toHaveLength(
    1,
  );
  const audit = (
    await db.query(
      "SELECT * FROM audit_logs WHERE entity_id=$1 AND action='client.reservation_claimed'",
      [guest.id],
    )
  ).rows;
  expect(audit).toHaveLength(1);
});
it("cadastro pode vincular uma reserva com prova válida sem importar outras do mesmo telefone", async () => {
  const phone = nextPhone(),
    a = await book(booking(phone), "visitor", db),
    b = await book(booking(phone), "visitor", db),
    account = await register({ phone, claimToken: a.token });
  expect(
    (await clientDashboard(account.account.id, db)).appointments.map(
      (x) => x.id,
    ),
  ).toEqual([a.id]);
  expect(
    (
      await db.query("SELECT client_account_id FROM appointments WHERE id=$1", [
        b.id,
      ])
    ).rows[0].client_account_id,
  ).toBe(null);
  await db.query(
    "UPDATE appointments SET token_expires=now()-interval '1 day' WHERE id=$1",
    [b.id],
  );
  await expect(
    locked(db, (tx) => claimClientReservation(tx, account.account.id, b.token)),
  ).rejects.toThrow("não pode");
});
it("remarcação, consulta de vagas e cancelamento autorizam o proprietário e preservam regras", async () => {
  const a = await register(),
    b = await register(),
    r = await book(booking(a.account.phone), "visitor", db, a.account.id);
  await expect(
    clientSlots(b.account.id, r.id, dayKey(r.start), db),
  ).rejects.toThrow("não encontrado");
  await expect(
    clientAppointmentAction(b.account.id, { id: r.id, action: "cancel" }, db),
  ).rejects.toThrow("não encontrado");
  const slots = await clientSlots(a.account.id, r.id, dayKey(r.start), db);
  const start = slots.slots.find((x) => x !== r.start)!;
  await clientAppointmentAction(
    a.account.id,
    { id: r.id, action: "reschedule", start },
    db,
  );
  expect(
    (await clientDashboard(a.account.id, db)).appointments[0].start_at,
  ).toEqual(new Date(start));
  await clientAppointmentAction(
    a.account.id,
    { id: r.id, action: "cancel" },
    db,
  );
  expect((await clientDashboard(a.account.id, db)).appointments[0].status).toBe(
    "cancelled",
  );
  expect(
    (
      await db.query(
        "SELECT * FROM schedule_occupancy WHERE appointment_id=$1",
        [r.id],
      )
    ).rows,
  ).toHaveLength(0);
  await expect(
    clientAppointmentAction(a.account.id, { id: r.id, action: "confirm" }, db),
  ).rejects.toThrow();
});
it("recuperação é de uso único, troca senha e revoga todas as sessões", async () => {
  const a = await register(),
    login = await loginClient(
      { phone: a.account.phone, password },
      undefined,
      db,
    ),
    nextPassword = "Minha nova frase segura 2027",
    result = await recoverClient(
      {
        phone: a.account.phone,
        recoveryCode: a.recoveryCode,
        password: nextPassword,
      },
      db,
    );
  expect(await clientSession(a.token, db)).toBe(null);
  expect(await clientSession(login.token, db)).toBe(null);
  await expect(
    recoverClient(
      {
        phone: a.account.phone,
        recoveryCode: a.recoveryCode,
        password: nextPassword,
      },
      db,
    ),
  ).rejects.toThrow("Não foi possível recuperar");
  await expect(
    loginClient({ phone: a.account.phone, password }, undefined, db),
  ).rejects.toThrow("Não foi possível entrar");
  expect(
    (
      await loginClient(
        { phone: a.account.phone, password: nextPassword },
        undefined,
        db,
      )
    ).account.id,
  ).toBe(a.account.id);
  expect(result.recoveryCode).not.toBe(a.recoveryCode);
});
it("editar perfil exige senha, não altera o cadastro operacional de outro visitante e preserva escopo", async () => {
  const phone = nextPhone(),
    guest = await book(
      booking(phone, { name: "Dono da reserva visitante" }),
      "visitor",
      db,
    ),
    a = await register({ phone });
  await expect(
    clientProfile(
      a.account.id,
      { name: "Contato novo", phone, email: "", password: "errada" },
      db,
    ),
  ).rejects.toThrow("senha atual");
  await clientProfile(
    a.account.id,
    { name: "Contato novo", phone, email: "novo@example.invalid", password },
    db,
  );
  expect((await clientDashboard(a.account.id, db)).account.name).toBe(
    "Contato novo",
  );
  expect((await reservation(db, guest.token)).customer.name).toBe(
    "Dono da reserva visitante",
  );
  expect((await clientDashboard(a.account.id, db)).appointments).toHaveLength(
    0,
  );
});
it("sessões vencem, logout de cliente não afeta a sessão administrativa", async () => {
  const a = await register();
  await db.query(
    "INSERT INTO sessions(id,user_id,expires_at) VALUES('admin-session','ph',now()+interval '1 hour')",
  );
  await logoutClient(a.token, db);
  expect(await clientSession(a.token, db)).toBe(null);
  expect(
    (await db.query("SELECT id FROM sessions WHERE id='admin-session'")).rows,
  ).toHaveLength(1);
  const login = await loginClient(
    { phone: a.account.phone, password },
    undefined,
    db,
  );
  await db.query(
    "UPDATE client_sessions SET expires_at=now()-interval '1 minute' WHERE id=$1",
    [hash(login.token)],
  );
  expect(await clientSession(login.token, db)).toBe(null);
});
it("encerramento exige resolver reservas; anonimiza apenas contatos próprios e mantém operações", async () => {
  const a = await register(),
    r = await book(booking(a.account.phone), "visitor", db, a.account.id);
  await expect(
    clientSecurity(a.account.id, { operation: "delete", password }, db),
  ).rejects.toThrow("agendamentos em aberto");
  await clientAppointmentAction(
    a.account.id,
    { id: r.id, action: "cancel" },
    db,
  );
  const before = await snapshot(db);
  await clientSecurity(a.account.id, { operation: "delete", password }, db);
  expect(await clientSession(a.token, db)).toBe(null);
  const after = await snapshot(db);
  expect(after.appointments.length).toBe(before.appointments.length);
  const record = after.appointments.find((x) => x.id === r.id)!;
  expect(record.customer_name).toBe("Cliente anonimizado");
  expect(record.phone).not.toBe(a.account.phone);
  await expect(
    loginClient({ phone: a.account.phone, password }, undefined, db),
  ).rejects.toThrow("Não foi possível entrar");
});
it("tentativas inválidas permanecem limitadas mesmo quando o login falha", async () => {
  const phone = nextPhone();
  for (let i = 0; i < 10; i++)
    await expect(
      loginClient({ phone, password: "Senha incorreta" }, undefined, db),
    ).rejects.toThrow("Não foi possível entrar");
  await expect(
    loginClient({ phone, password: "Senha incorreta" }, undefined, db),
  ).rejects.toThrow("Muitas tentativas");
});
it("parser de vínculos aceita somente código ou link da própria aplicação", () => {
  const token = "a".repeat(43);
  expect(reservationToken(token, "https://ph.example")).toBe(token);
  expect(
    reservationToken(
      "https://ph.example/reserva/" + token,
      "https://ph.example",
    ),
  ).toBe(token);
  expect(() =>
    reservationToken(
      "https://outra.example/reserva/" + token,
      "https://ph.example",
    ),
  ).toThrow("Fade");
});

it("falha na prova de vínculo desfaz o cadastro inteiro e não deixa sessão parcial", async () => {
  const number = nextPhone(),
    sessions = (await db.query("SELECT id FROM client_sessions")).rows.length;
  await expect(
    registerClient(
      {
        name: "Cadastro inválido",
        phone: number,
        email: "",
        password,
        claimToken: "x".repeat(43),
      },
      undefined,
      db,
    ),
  ).rejects.toThrow("não pode ser vinculado");
  expect(
    (await db.query("SELECT id FROM client_accounts WHERE phone=$1", [number]))
      .rows,
  ).toHaveLength(0);
  expect((await db.query("SELECT id FROM client_sessions")).rows).toHaveLength(
    sessions,
  );
});
it("trocar a senha exige reautenticação, invalida sessões e substitui o código anterior", async () => {
  const a = await register(),
    newPassword = "Outra frase segura e pessoal 2027";
  await expect(
    clientSecurity(
      a.account.id,
      { operation: "password", password: "incorreta", newPassword },
      db,
    ),
  ).rejects.toThrow("senha atual");
  const changed = await clientSecurity(
    a.account.id,
    { operation: "password", password, newPassword },
    db,
  );
  expect(await clientSession(a.token, db)).toBe(null);
  await expect(
    loginClient({ phone: a.account.phone, password }, undefined, db),
  ).rejects.toThrow("Não foi possível entrar");
  const login = await loginClient(
    { phone: a.account.phone, password: newPassword },
    undefined,
    db,
  );
  expect(login.account.id).toBe(a.account.id);
  await expect(
    recoverClient(
      {
        phone: a.account.phone,
        password: newPassword,
        recoveryCode: a.recoveryCode,
      },
      db,
    ),
  ).rejects.toThrow("Não foi possível recuperar");
  const rotated = await clientSecurity(
    a.account.id,
    { operation: "recovery", password: newPassword },
    db,
  );
  expect(rotated.recoveryCode).not.toBe(changed.recoveryCode);
  expect(await clientSession(login.token, db)).toBe(null);
  await expect(
    recoverClient(
      {
        phone: a.account.phone,
        password: newPassword,
        recoveryCode: changed.recoveryCode,
      },
      db,
    ),
  ).rejects.toThrow("Não foi possível recuperar");
});
