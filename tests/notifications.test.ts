import { beforeAll, afterAll, it, expect } from "vitest";
import { createDatabase, locked, settings, type Database } from "../src/lib/db";
import { book, adminAction, changeAppointment } from "../src/lib/service";
import { availability } from "../src/lib/availability";
import {
  notificationPage,
  notificationAction,
  notificationHistory,
  emitNotification,
} from "../src/lib/notifications";
import {
  notificationDescription,
  notificationDay,
} from "../src/lib/notification-model";
import { dayKey, addDay, localDate } from "../src/lib/time";
import { id } from "../src/lib/security";
let db: Database,
  seq = 3;
beforeAll(async () => {
  db = await createDatabase("memory://");
  await db.query(
    "INSERT INTO users(id,name,email,password_hash,role) VALUES('a','PH','a@example.invalid','x','admin'),('b','Outro administrador','b@example.invalid','x','admin'),('staff','Equipe','staff@example.invalid','x','staff')",
  );
  await db.query(
    "INSERT INTO services(id,name,price,duration,preparation) VALUES('cut','Corte',4500,35,5)",
  );
  const config = await settings(db);
  await db.query("UPDATE settings SET value=$1", [
    JSON.stringify({
      ...config,
      minNotice: 0,
      closedDays: [],
      opening: 0,
      closing: 1440,
      breakStart: 0,
      breakEnd: 0,
      horizon: 365,
    }),
  ]);
});
afterAll(async () => {
  await db.close();
});
async function create() {
  return book(
    {
      name: "Lucas de teste",
      phone: "81999994444",
      email: "",
      serviceIds: ["cut"],
      start: localDate(
        addDay(dayKey(), ++seq),
        600,
        "America/Recife",
      ).toISOString(),
      key: id(),
    },
    "visitor",
    db,
  );
}
const page = (user = "a", options = {}) => notificationPage(user, options, db);
it("reserva e repetição idempotente produzem um aviso específico, na mesma transação", async () => {
  const input = {
    name: "Lucas",
    phone: "81999994443",
    email: "",
    serviceIds: ["cut"],
    start: localDate(
      addDay(dayKey(), ++seq),
      600,
      "America/Recife",
    ).toISOString(),
    key: id(),
  };
  const a = await book(input, "visitor", db);
  await book(input, "visitor", db);
  const rows = (
    await db.query("SELECT * FROM notifications WHERE appointment_id=$1", [
      a.id,
    ])
  ).rows;
  expect(rows).toHaveLength(1);
  expect(rows[0].kind).toBe("booking_pending");
  expect(notificationDescription(rows[0], "America/Recife")).toContain(
    "Lucas reservou Corte",
  );
  expect(
    (
      await db.query(
        "SELECT * FROM notification_recipients WHERE notification_id=$1",
        [rows[0].id],
      )
    ).rows,
  ).toHaveLength(2);
});
it("leitura e arquivo são pessoais; restaurar não altera o atendimento", async () => {
  const a = await create(),
    n = (await page()).items.find((n) => n.appointment_id === a.id)!;
  await notificationAction(
    "a",
    { operation: "read", id: n.id, revision: 1 },
    db,
  );
  expect((await page()).items.find((x) => x.id === n.id)?.read).toBe(true);
  expect((await page("b")).items.find((x) => x.id === n.id)?.read).toBe(false);
  await notificationAction(
    "a",
    { operation: "archive", id: n.id, revision: 1 },
    db,
  );
  expect((await page()).items.some((x) => x.id === n.id)).toBe(false);
  expect(
    (await page("a", { archived: true })).items.some((x) => x.id === n.id),
  ).toBe(true);
  expect(
    (await db.query("SELECT status FROM appointments WHERE id=$1", [a.id]))
      .rows[0].status,
  ).toBe("pending");
  await notificationAction(
    "a",
    { operation: "restore", id: n.id, revision: 1 },
    db,
  );
  expect((await page()).items.find((x) => x.id === n.id)?.read).toBe(true);
});
it("usuários sem permissão e destinatários diferentes não acessam estado nem histórico", async () => {
  const n = await locked(db, (tx) =>
    emitNotification(tx, { kind: "legacy", title: "Pessoal", recipient: "a" }),
  );
  await expect(page("staff")).rejects.toThrow("Acesso restrito");
  await expect(
    notificationAction("b", { operation: "archive", id: n, revision: 1 }, db),
  ).rejects.toThrow("não encontrada");
  await expect(notificationHistory("b", n!, db)).rejects.toThrow(
    "não encontrada",
  );
  await expect(
    notificationAction(
      "staff",
      { operation: "read_all", before: new Date().toISOString() },
      db,
    ),
  ).rejects.toThrow("Acesso restrito");
});
it("marcar todas usa o corte da consulta e não apaga a leitura de eventos novos", async () => {
  const before = await page();
  const fresh = await create();
  await notificationAction(
    "a",
    { operation: "read_all", before: before.asOf },
    db,
  );
  const after = await page();
  expect(after.items.find((n) => n.appointment_id === fresh.id)?.read).toBe(
    false,
  );
  expect(
    after.items
      .filter((n) => new Date(n.created_at).getTime() < Date.parse(before.asOf))
      .every((n) => n.read),
  ).toBe(true);
});
it("remarcações consecutivas têm histórico e revisão; repetição sem mudança não gera evento", async () => {
  const a = await create();
  const change = (minutes: number) =>
    locked(db, (tx) =>
      changeAppointment(
        tx,
        a.id,
        "reschedule",
        {
          start: localDate(
            addDay(dayKey(), seq),
            minutes,
            "America/Recife",
          ).toISOString(),
        },
        "reservation-link",
        true,
      ),
    );
  await change(660);
  await change(720);
  await change(720);
  const rows = (
    await db.query(
      "SELECT * FROM notifications WHERE appointment_id=$1 AND kind='booking_rescheduled'",
      [a.id],
    )
  ).rows;
  expect(rows).toHaveLength(1);
  expect(rows[0].event_count).toBe(2);
  expect((await notificationHistory("a", rows[0].id, db)).items).toHaveLength(
    2,
  );
  await expect(
    notificationAction(
      "a",
      { operation: "read", id: rows[0].id, revision: 1 },
      db,
    ),
  ).rejects.toThrow("atualizada");
  await change(780);
  expect(
    (await page()).items.find((n) => n.id === rows[0].id)?.event_count,
  ).toBe(3);
  await locked(db, (tx) =>
    changeAppointment(tx, a.id, "cancel", {}, "reservation-link", true),
  );
  const all = (
    await db.query("SELECT * FROM notifications WHERE appointment_id=$1", [
      a.id,
    ])
  ).rows;
  expect(all.filter((n) => n.kind === "booking_cancelled")).toHaveLength(1);
  expect(all.filter((n) => n.kind === "booking_rescheduled")).toHaveLength(1);
  expect(
    notificationDescription(
      all.find((n) => n.kind === "booking_cancelled")!,
      "America/Recife",
    ),
  ).toContain("Horário liberado");
  await expect(
    locked(db, (tx) =>
      changeAppointment(tx, a.id, "cancel", {}, "reservation-link", true),
    ),
  ).rejects.toThrow();
  expect(
    (
      await db.query("SELECT * FROM notifications WHERE appointment_id=$1", [
        a.id,
      ])
    ).rows,
  ).toHaveLength(3);
});
it("lembrete depende da preferência e do horário real, sem repetir nas consultas", async () => {
  const today = dayKey();
  let slots = await availability(db, today, ["cut"]);
  if (!slots.length) slots = await availability(db, addDay(today, 1), ["cut"]);
  const a = await book(
    {
      name: "Atendimento próximo real",
      phone: "81999994442",
      serviceIds: ["cut"],
      start: slots[0],
      key: id(),
    },
    "visitor",
    db,
  );
  await adminAction("appointment.confirm", { id: a.id }, "a", db);
  expect(
    (await page()).items.some(
      (n) => n.kind === "upcoming" && n.appointment_id === a.id,
    ),
  ).toBe(false);
  await notificationAction(
    "a",
    { operation: "preferences", upcomingMinutes: 30 },
    db,
  );
  await page();
  await page();
  const rows = (
    await db.query(
      "SELECT * FROM notifications WHERE kind='upcoming' AND appointment_id=$1",
      [a.id],
    )
  ).rows;
  expect(rows).toHaveLength(1);
  expect((await page("b")).items.some((n) => n.id === rows[0].id)).toBe(false);
  await notificationAction(
    "a",
    { operation: "preferences", upcomingMinutes: 0 },
    db,
  );
  expect((await page()).items.some((n) => n.id === rows[0].id)).toBe(false);
});
it("saldo pendente é avisado após 30 minutos, pagamento resolve e estorno pode reabrir", async () => {
  const a = await create();
  for (const action of ["confirm", "start", "complete"])
    await adminAction("appointment." + action, { id: a.id }, "a", db);
  expect(
    (await page()).items.some(
      (n) => n.kind === "payment_pending" && n.appointment_id === a.id,
    ),
  ).toBe(false);
  await db.query(
    "UPDATE audit_logs SET created_at=now()-interval '31 minutes' WHERE entity_id=$1 AND action='booking.complete'",
    [a.id],
  );
  await page();
  await page();
  expect(
    (
      await db.query(
        "SELECT * FROM notifications WHERE appointment_id=$1 AND kind='payment_pending'",
        [a.id],
      )
    ).rows,
  ).toHaveLength(1);
  await adminAction(
    "payment",
    { id: a.id, amount: 4500, method: "pix", key: id() },
    "a",
    db,
  );
  expect(
    (await page()).items.some(
      (n) => n.kind === "payment_pending" && n.appointment_id === a.id,
    ),
  ).toBe(false);
  const p = (
    await db.query("SELECT id FROM payments WHERE appointment_id=$1", [a.id])
  ).rows[0];
  await adminAction(
    "refund",
    { id: p.id, amount: 4500, reason: "Devolução teste", key: id() },
    "a",
    db,
  );
  expect(
    (await page()).items.some(
      (n) => n.kind === "payment_pending" && n.appointment_id === a.id,
    ),
  ).toBe(true);
  expect(
    (
      await db.query(
        "SELECT * FROM notifications WHERE appointment_id=$1 AND kind='payment_pending'",
        [a.id],
      )
    ).rows,
  ).toHaveLength(2);
});
it("paginação preserva todos os registros, inclusive horários iguais com microssegundos", async () => {
  await locked(db, async (tx) => {
    for (let i = 0; i < 47; i++)
      await emitNotification(tx, {
        kind: "legacy",
        title: "Registro " + i,
        recipient: "a",
      });
  });
  await db.query(
    "UPDATE notifications SET created_at='2026-01-01T00:00:00.000000Z'::timestamptz+(split_part(title,' ',2)::int*interval '1 microsecond') WHERE title LIKE 'Registro %'",
  );
  const expected = Number(
    (
      await db.query(
        "SELECT COUNT(*)::int AS count FROM notification_recipients WHERE user_id='a' AND archived_at IS NULL",
      )
    ).rows[0].count,
  );
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const result = await page("a", { limit: 7, cursor });
    ids.push(...result.items.map((n) => n.id));
    cursor = result.nextCursor || undefined;
  } while (cursor);
  expect(new Set(ids).size).toBe(expected);
  expect(ids).toHaveLength(expected);
  await expect(page("a", { cursor: "invalid" })).rejects.toThrow("inválida");
});
it("agrupamento diário respeita Recife inclusive quando UTC já virou o dia", () => {
  const now = new Date("2026-11-16T01:00:00Z");
  expect(notificationDay("2026-11-15T23:00:00Z", "America/Recife", now)).toBe(
    "Hoje",
  );
  expect(notificationDay("2026-11-15T01:00:00Z", "America/Recife", now)).toBe(
    "Ontem",
  );
});

it("migração preserva leitura legada e reabrir não desfaz arquivo pessoal", async () => {
  const { default: path } = await import("node:path");
  const location = path.join(
    process.cwd(),
    ".data",
    "notifications-migration-" + id(),
  );
  const first = await createDatabase(location);
  await first.query(
    "INSERT INTO users(id,name,email,password_hash) VALUES('legacy','PH','legacy@example.invalid','x')",
  );
  await first.query(
    "INSERT INTO notifications(id,title,detail,read) VALUES('legacy-event','Reserva anterior','Histórico existente',true)",
  );
  await first.query("DELETE FROM schema_migrations WHERE version=5");
  await first.close();
  const second = await createDatabase(location);
  expect((await notificationPage("legacy", {}, second)).items[0].read).toBe(
    true,
  );
  await notificationAction(
    "legacy",
    { operation: "archive", id: "legacy-event", revision: 1 },
    second,
  );
  await second.close();
  const third = await createDatabase(location);
  expect((await notificationPage("legacy", {}, third)).items).toHaveLength(0);
  expect(
    (await notificationPage("legacy", { archived: true }, third)).items[0].id,
  ).toBe("legacy-event");
  expect(
    (
      await third.query(
        "SELECT * FROM notification_events WHERE notification_id=$1",
        ["legacy-event"],
      )
    ).rows,
  ).toHaveLength(1);
  await third.close();
});
