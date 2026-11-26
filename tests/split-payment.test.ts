import { beforeAll, afterAll, it, expect } from "vitest";
import { createDatabase, type Database } from "../src/lib/db";
import { book, adminAction, snapshot } from "../src/lib/service";
import { dayKey, addDay, localDate } from "../src/lib/time";
import { id, passwordHash } from "../src/lib/security";
let db: Database,
  seq = 20;
beforeAll(async () => {
  db = await createDatabase("memory://");
  await db.query(
    "INSERT INTO users(id,name,email,password_hash) VALUES('admin','PH','partes@example.invalid',$1)",
    [passwordHash("senha-segura-123")],
  );
  await db.query(
    "INSERT INTO services(id,name,price,duration,preparation) VALUES('cut','Corte',4500,35,5)",
  );
});
afterAll(async () => {
  await db.close();
});
async function create() {
  let day = addDay(dayKey(), ++seq);
  while (new Date(day + "T12:00:00Z").getUTCDay() === 0) day = addDay(day, 1);
  seq++;
  return book(
    {
      name: "Pagamento dividido",
      phone: "11900005550",
      email: "",
      serviceIds: ["cut"],
      start: localDate(day, 540, "America/Recife").toISOString(),
      source: "manual",
      key: id(),
    },
    "admin",
    db,
  );
}
it("grava duas formas em uma transação, preserva soma e auditoria", async () => {
  const a = await create();
  await adminAction(
    "payment.split",
    {
      id: a.id,
      parts: [
        { amount: 2000, method: "pix" },
        { amount: 2500, method: "cash" },
      ],
      key: id(),
    },
    "admin",
    db,
  );
  const state = await snapshot(db);
  expect(state.appointments.find((v) => v.id === a.id)?.paid).toBe(4500);
  expect(
    state.payments
      .filter((p) => p.appointment_id === a.id)
      .map((p) => p.method)
      .sort(),
  ).toEqual(["cash", "pix"]);
  expect(
    state.audit.filter(
      (a) => a.action === "payment.recorded" && a.detail.group,
    ),
  ).toHaveLength(2);
});
it("cliques repetidos simultâneos com a mesma chave não duplicam partes", async () => {
  const a = await create(),
    payload = {
      id: a.id,
      parts: [
        { amount: 500, method: "cash" },
        { amount: 1000, method: "credit" },
      ],
      key: id(),
    };
  await Promise.all([
    adminAction("payment.split", payload, "admin", db),
    adminAction("payment.split", payload, "admin", db),
  ]);
  const state = await snapshot(db);
  expect(state.payments.filter((p) => p.appointment_id === a.id)).toHaveLength(
    2,
  );
  expect(state.appointments.find((v) => v.id === a.id)?.paid).toBe(1500);
});
it("rejeita alteração de uma parte ao reutilizar a chave", async () => {
  const a = await create(),
    payload = {
      id: a.id,
      parts: [
        { amount: 500, method: "pix" },
        { amount: 1000, method: "cash" },
      ],
      key: id(),
    };
  await adminAction("payment.split", payload, "admin", db);
  await expect(
    adminAction(
      "payment.split",
      {
        ...payload,
        parts: [
          { amount: 500, method: "pix" },
          { amount: 1100, method: "cash" },
        ],
      },
      "admin",
      db,
    ),
  ).rejects.toThrow("Requisição já utilizada");
});
it("saldo é revalidado para recebimentos concorrentes, sem gravar parte de um grupo", async () => {
  const a = await create();
  const outcomes = await Promise.allSettled(
    [1, 2].map(() =>
      adminAction(
        "payment.split",
        {
          id: a.id,
          parts: [
            { amount: 1000, method: "pix" },
            { amount: 2000, method: "debit" },
          ],
          key: id(),
        },
        "admin",
        db,
      ),
    ),
  );
  expect(outcomes.filter((v) => v.status === "fulfilled")).toHaveLength(1);
  expect(
    (await snapshot(db)).payments.filter((p) => p.appointment_id === a.id),
  ).toHaveLength(2);
});
it("falha de banco na segunda parte desfaz também a primeira", async () => {
  const a = await create();
  await db.query(
    "ALTER TABLE payments ADD CONSTRAINT test_no_other CHECK(method <> 'other') NOT VALID",
  );
  try {
    await expect(
      adminAction(
        "payment.split",
        {
          id: a.id,
          parts: [
            { amount: 500, method: "pix" },
            { amount: 500, method: "other" },
          ],
          key: id(),
        },
        "admin",
        db,
      ),
    ).rejects.toThrow();
    expect(
      (await snapshot(db)).payments.filter((p) => p.appointment_id === a.id),
    ).toHaveLength(0);
  } finally {
    await db.query("ALTER TABLE payments DROP CONSTRAINT test_no_other");
  }
});
