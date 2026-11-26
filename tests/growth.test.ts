import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { createDatabase, defaults, locked, type Database } from "../src/lib/db";
import { growthAction, growthData, preferenceData } from "../src/lib/growth";
import { book, changeAppointment, snapshot } from "../src/lib/service";
import { availability } from "../src/lib/availability";
import {
  acceptOffer,
  queueAutomations,
  runAutomations,
  waitlistOffer,
} from "../src/lib/automations";
import { reconcileDeposit, verifyPaymentSignature } from "../src/lib/deposits";
import { dayKey, addDay, localDate } from "../src/lib/time";
import { hash, id } from "../src/lib/security";
import { metrics } from "../src/lib/metrics";
import { capacity, teamCapacity } from "../src/lib/capacity";
import type { Row, Snapshot } from "../src/lib/types";
let db: Database;
const zone = "America/Sao_Paulo";
const day = (n: number) => addDay(dayKey(new Date(), zone), n);
const start = (n: number, m = 540) => localDate(day(n), m, zone).toISOString();
const input = (n: number, extra: Row = {}) => ({
  name: "Cliente Crescimento",
  phone: "11987654321",
  email: "test@example.invalid",
  serviceIds: ["cut"],
  start: start(n),
  key: id(),
  ...extra,
});
beforeAll(async () => {
  db = await createDatabase("memory://");
  await db.query("UPDATE settings SET value=$1 WHERE id=1", [
    JSON.stringify({
      ...defaults,
      timezone: zone,
      closedDays: [],
      horizon: 365,
      minNotice: 0,
    }),
  ]);
  await db.query(
    "INSERT INTO users(id,name,email,password_hash) VALUES('admin','PH','growth@example.invalid','disabled')",
  );
  await db.query(
    "INSERT INTO services(id,name,price,duration,preparation) VALUES('cut','Corte',4500,30,0)",
  );
});
afterAll(async () => {
  await db.close();
});
describe("Agenda, relacionamento e pacotes", () => {
  it("permite dois barbeiros no mesmo horário e mantém a taxa contratada", async () => {
    await growthAction(
      "professional",
      {
        id: "second",
        name: "Segundo Barbeiro",
        specialty: "Degradê",
        active: true,
        commission: 30,
      },
      "admin",
      db,
    );
    const a = await book(input(2), "admin", db),
      b = await book(input(2, { professionalId: "second" }), "admin", db);
    expect(a.id).not.toBe(b.id);
    const firstCapacity = await capacity(db, day(2), "ph"),
      secondCapacity = await capacity(db, day(2), "second"),
      combined = await teamCapacity(db, day(2));
    expect(firstCapacity.bookedMinutes).toBe(30);
    expect(secondCapacity.bookedMinutes).toBe(30);
    expect(combined.bookedMinutes).toBe(60);
    expect(combined.workingMinutes).toBe(
      firstCapacity.workingMinutes + secondCapacity.workingMinutes,
    );
    expect(
      await availability(db, day(2), ["cut"], undefined, new Date(), "second"),
    ).not.toContain(start(2));
    await growthAction(
      "professional",
      { id: "second", name: "Segundo Barbeiro", active: true, commission: 50 },
      "admin",
      db,
    );
    expect(
      (
        await db.query(
          "SELECT commission_basis_points FROM appointments WHERE id=$1",
          [b.id],
        )
      ).rows[0].commission_basis_points,
    ).toBe(3000);
    await expect(
      growthAction(
        "professional",
        {
          id: "second",
          name: "Segundo Barbeiro",
          active: false,
          commission: 50,
        },
        "admin",
        db,
      ),
    ).rejects.toThrow("futuros");
  });
  it("salva expediente semanal, calcula horários e recusa mudança conflitante", async () => {
    const hours = Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      closed: false,
      opening: 540,
      closing: 1080,
      break_start: 720,
      break_end: 780,
    }));
    await growthAction(
      "hours",
      { professionalId: "second", days: hours },
      "admin",
      db,
    );
    expect(
      await availability(db, day(3), ["cut"], undefined, new Date(), "second"),
    ).toContain(start(3));
    const closed = hours.map((h) => ({ ...h, closed: true }));
    await expect(
      growthAction(
        "hours",
        { professionalId: "second", days: closed },
        "admin",
        db,
      ),
    ).rejects.toThrow("conflita");
    expect(
      (
        await db.query(
          "SELECT closed FROM weekly_hours WHERE professional_id='second'",
        )
      ).rows.every((h) => !h.closed),
    ).toBe(true);
  });
  it("cria recorrência de forma atômica, idempotente e no horário local", async () => {
    const c = (
      await db.query("SELECT id FROM customers WHERE phone='11987654321'")
    ).rows[0];
    const p = {
      customerId: c.id,
      serviceIds: ["cut"],
      professionalId: "ph",
      start: start(5),
      intervalDays: 7,
      count: 3,
      key: id(),
    };
    const result = (await growthAction("recurrence", p, "admin", db)) as Row;
    expect(result.ids).toHaveLength(3);
    expect(await growthAction("recurrence", p, "admin", db)).toEqual(result);
    expect(
      (
        await db.query(
          "SELECT count(DISTINCT recurrence_id)::int AS n FROM appointments WHERE id=ANY($1::text[])",
          [result.ids],
        )
      ).rows[0].n,
    ).toBe(1);
    await book(input(40), "admin", db);
    await expect(
      growthAction(
        "recurrence",
        { ...p, start: start(33), key: id() },
        "admin",
        db,
      ),
    ).rejects.toThrow("disponível");
    expect(
      (
        await db.query("SELECT id FROM appointments WHERE start_at=$1", [
          start(33),
        ])
      ).rows,
    ).toHaveLength(0);
  });
  it("guarda preferências e exige consentimento das fotos e do contato", async () => {
    const c = (await db.query("SELECT * FROM customers LIMIT 1")).rows[0];
    await growthAction(
      "preferences",
      {
        customerId: c.id,
        clipper: "0,5",
        finish: "Natural",
        preferences: "Sem navalha",
        photoIds: [],
      },
      "admin",
      db,
    );
    expect((await preferenceData(db, c.id)).preferences.clipper).toBe("0,5");
    await expect(
      growthAction(
        "preferences",
        {
          customerId: c.id,
          clipper: "",
          finish: "",
          preferences: "",
          photoIds: ["missing"],
        },
        "admin",
        db,
      ),
    ).rejects.toThrow("autorizadas");
    await expect(
      growthAction(
        "contact",
        { customerId: c.id, channel: "whatsapp", note: "Convite de retorno" },
        "admin",
        db,
      ),
    ).rejects.toThrow("autorizou");
    await db.query("UPDATE customers SET communication=true WHERE id=$1", [
      c.id,
    ]);
    await growthAction(
      "contact",
      { customerId: c.id, channel: "whatsapp", note: "Convite registrado" },
      "admin",
      db,
    );
    expect((await preferenceData(db, c.id)).contacts).toHaveLength(1);
  });
  it("recebe o pacote uma vez, quita com crédito e impede uso duplicado", async () => {
    const c = (
      await db.query("SELECT id FROM customers WHERE phone='11987654321'")
    ).rows[0];
    await growthAction(
      "package",
      {
        id: "pkg",
        name: "Quatro cortes",
        serviceId: "cut",
        credits: 4,
        price: 16000,
        validityDays: 90,
        active: true,
      },
      "admin",
      db,
    );
    const purchase = {
      packageId: "pkg",
      customerId: c.id,
      method: "pix",
      key: id(),
    };
    await growthAction("purchase", purchase, "admin", db);
    await growthAction("purchase", purchase, "admin", db);
    const pp = (
      await db.query("SELECT * FROM package_purchases WHERE package_id='pkg'")
    ).rows[0];
    const a = await book(input(60), "admin", db);
    for (const action of ["confirm", "start", "complete"])
      await locked(db, (tx) =>
        changeAppointment(tx, a.id, action, {}, "admin"),
      );
    const before = await snapshot(db, "admin");
    await growthAction(
      "redeem",
      { purchaseId: pp.id, appointmentId: a.id },
      "admin",
      db,
    );
    await expect(
      growthAction(
        "redeem",
        { purchaseId: pp.id, appointmentId: a.id },
        "admin",
        db,
      ),
    ).rejects.toThrow("elegível");
    const after = await snapshot(db, "admin");
    expect(after.appointments.find((v) => v.id === a.id)?.paid).toBe(4500);
    expect(
      after.payments.filter((p) => p.package_purchase_id === pp.id),
    ).toHaveLength(1);
    expect(metrics(after as Snapshot, day(-1), day(1)).received).toBe(
      metrics(before as Snapshot, day(-1), day(1)).received,
    );
    expect(
      (await growthData(db)).purchases.find((p) => p.id === pp.id)?.used,
    ).toBe(1);
    await expect(
      growthAction(
        "revoke-package",
        { purchaseId: pp.id, reason: "Devolução", key: id() },
        "admin",
        db,
      ),
    ).rejects.toThrow("utilizados");
  });
  it("revoga e estorna um pacote sem uso sem apagar a venda", async () => {
    const c = (await db.query("SELECT id FROM customers LIMIT 1")).rows[0];
    await growthAction(
      "purchase",
      { packageId: "pkg", customerId: c.id, method: "cash", key: id() },
      "admin",
      db,
    );
    const p = (
      await db.query(
        "SELECT * FROM package_purchases WHERE revoked_at IS NULL AND NOT EXISTS(SELECT 1 FROM package_redemptions WHERE purchase_id=package_purchases.id) LIMIT 1",
      )
    ).rows[0];
    const payload = {
      purchaseId: p.id,
      reason: "Devolução solicitada",
      key: id(),
    };
    await growthAction("revoke-package", payload, "admin", db);
    await growthAction("revoke-package", payload, "admin", db);
    expect(
      (
        await db.query(
          "SELECT * FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE p.package_purchase_id=$1",
          [p.id],
        )
      ).rows,
    ).toHaveLength(1);
  });
});
describe("Automações e pagamentos", () => {
  it("enfileira uma vez, envia uma vez e gera link pessoal válido", async () => {
    await growthAction(
      "automations",
      {
        reminders: true,
        reminderHours: 72,
        channel: "email",
        waitlist: false,
        depositPercent: 0,
      },
      "admin",
      db,
    );
    await queueAutomations(db);
    await queueAutomations(db);
    const records = (
      await db.query("SELECT * FROM outbound_messages WHERE status='queued'")
    ).rows;
    expect(records.length).toBeGreaterThan(0);
    expect(new Set(records.map((m) => m.dedupe_key)).size).toBe(records.length);
    const sent: Row[] = [];
    await runAutomations(
      db,
      async (m) => {
        sent.push(m);
      },
      true,
    );
    await runAutomations(
      db,
      async (m) => {
        sent.push(m);
      },
      true,
    );
    expect(sent).toHaveLength(records.length);
    const token = sent[0].body.split("/reserva/")[1];
    expect(
      (
        await db.query(
          "SELECT appointment_id FROM reminder_links WHERE token_hash=$1",
          [hash(token)],
        )
      ).rows,
    ).toHaveLength(1);
  });
  it("falha de entrega fica disponível para revisão sem repetição automática", async () => {
    await db.query(
      "INSERT INTO outbound_messages(id,dedupe_key,channel,destination,body,due_at) VALUES('failure','failure','email','test@example.invalid','Teste',now())",
    );
    let attempts = 0;
    await runAutomations(
      db,
      async () => {
        attempts++;
        throw Error("offline");
      },
      true,
    );
    await runAutomations(
      db,
      async () => {
        attempts++;
      },
      true,
    );
    expect(attempts).toBe(1);
    expect(
      (
        await db.query(
          "SELECT status FROM outbound_messages WHERE id='failure'",
        )
      ).rows[0].status,
    ).toBe("failed");
  });
  it("convite de espera expira e revalida concorrência ao aceitar", async () => {
    await db.query(
      "INSERT INTO waitlist(id,name,phone,service_id,date,start_minute,end_minute,consent) VALUES('w','Cliente Espera','11988776655','cut',$1,540,600,true)",
      [day(80)],
    );
    const token = "waitlist-secret-token-012345678901234567890";
    await db.query(
      "INSERT INTO waitlist_offers(id,waitlist_id,professional_id,start_at,token_hash,expires_at) VALUES('o','w','ph',$1,$2,now()+interval '30 minutes')",
      [start(80), hash(token)],
    );
    expect((await waitlistOffer(db, token)).service).toBe("Corte");
    await book(input(80), "admin", db);
    await expect(acceptOffer(db, token)).rejects.toThrow("disponível");
    expect(
      (await db.query("SELECT accepted_at FROM waitlist_offers WHERE id='o'"))
        .rows[0].accepted_at,
    ).toBeNull();
    await db.query("UPDATE waitlist_offers SET start_at=$1 WHERE id='o'", [
      start(81),
    ]);
    const r = await acceptOffer(db, token);
    expect(r.id).toBeTruthy();
    await expect(acceptOffer(db, token)).rejects.toThrow("utilizado");
  });
  it("valida HMAC e registra sinal uma única vez após confirmação do provedor", async () => {
    const ts = String(Date.now()),
      sig = createHmac("sha256", "test-secret")
        .update(`id:123;request-id:request;ts:${ts};`)
        .digest("hex");
    expect(
      verifyPaymentSignature(
        "123",
        "request",
        `ts=${ts},v1=${sig}`,
        "test-secret",
      ),
    ).toBe(true);
    expect(
      verifyPaymentSignature(
        "124",
        "request",
        `ts=${ts},v1=${sig}`,
        "test-secret",
      ),
    ).toBe(false);
    const a = await book(input(90), "admin", db);
    await db.query(
      "INSERT INTO deposit_orders(id,appointment_id,amount) VALUES('order',$1,1000)",
      [a.id],
    );
    const payment = {
      id: "provider-payment",
      status: "approved",
      external_reference: "order",
      transaction_amount: 10,
      currency_id: "BRL",
      payment_type_id: "bank_transfer",
    };
    await expect(
      reconcileDeposit(db, { ...payment, transaction_amount: 1 }),
    ).rejects.toThrow("valor");
    await reconcileDeposit(db, payment);
    await reconcileDeposit(db, payment);
    expect(
      (
        await db.query(
          "SELECT * FROM payments WHERE idempotency_key='mercadopago:provider-payment'",
        )
      ).rows,
    ).toHaveLength(1);
    expect(
      (await db.query("SELECT status FROM appointments WHERE id=$1", [a.id]))
        .rows[0].status,
    ).toBe("confirmed");
  });
});
