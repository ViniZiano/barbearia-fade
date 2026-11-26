import { beforeAll, describe, expect, it } from "vitest";
import { createDatabase, locked, settings, type Database } from "../src/lib/db";
import {
  adminAction,
  book,
  changeAppointment,
  reservation,
  snapshot,
  customer,
  joinWaitlist,
  cashSummary,
} from "../src/lib/service";
import { availability } from "../src/lib/availability";
import { addDay, dayKey, localDate } from "../src/lib/time";
import { id, passwordHash, verifyPassword } from "../src/lib/security";
import { settingsSchema, customerSchema } from "../src/lib/schemas";
import { metrics } from "../src/lib/metrics";
import type { Snapshot, Row } from "../src/lib/types";
let db: Database;
let seq = 0;
const zone = "America/Sao_Paulo";
let base: string;
const nextDate = () => {
  let d = addDay(base, ++seq);
  while (new Date(d + "T12:00:00Z").getUTCDay() === 0) d = addDay(d, 1);
  seq++;
  return d;
};
const input = (day: string, start = 540, extra: Row = {}) => ({
  name: "Cliente Teste",
  phone: "11987654321",
  email: "",
  serviceIds: ["cut"],
  start: localDate(day, start, zone).toISOString(),
  key: id(),
  ...extra,
});
beforeAll(async () => {
  db = await createDatabase("memory://");
  await db.query(
    "INSERT INTO users(id,name,email,password_hash) VALUES('admin','PH','ph@example.invalid',$1)",
    [passwordHash("uma-senha-segura-123")],
  );
  await db.query(
    "INSERT INTO services(id,name,price,duration,preparation) VALUES('cut','Corte',4500,35,5),('beard','Barba',3500,25,5)",
  );
  base = dayKey();
});
describe("Agenda e concorrência em PostgreSQL com exclusão GiST", () => {
  it("visitante não acessa histórico nem altera cadastro mestre pelo telefone", async () => {
    const d = nextDate(),
      a = await book(input(d), "visitor", db),
      b = await book(
        input(d, 600, { name: "Outro nome no mesmo telefone" }),
        "visitor",
        db,
      );
    const r = await reservation(db, b.token);
    expect(r.history).toHaveLength(1);
    expect(r.customer.name).toBe("Outro nome no mesmo telefone");
    expect(r.appointment).not.toHaveProperty("token_hash");
    expect(r.appointment).not.toHaveProperty("notes");
    const master = (
      await db.query("SELECT name FROM customers WHERE phone=$1", [
        "11987654321",
      ])
    ).rows[0].name;
    await locked(db, (tx) =>
      changeAppointment(
        tx,
        b.id,
        "profile",
        { name: "Contato corrigido", phone: "11944443333", email: "" },
        "reservation-link",
        true,
      ),
    );
    expect(
      (
        await db.query("SELECT name FROM customers WHERE phone=$1", [
          "11987654321",
        ])
      ).rows[0].name,
    ).toBe(master);
    expect((await reservation(db, b.token)).customer.name).toBe(
      "Contato corrigido",
    );
  });
  it("links renovados revogam a credencial antiga", async () => {
    const r = await book(input(nextDate()), "visitor", db),
      rotated = await adminAction("token.rotate", { id: r.id }, "admin", db);
    expect(rotated).toHaveProperty("token");
    await expect(reservation(db, r.token)).rejects.toThrow("expirado");
    expect((await reservation(db, (rotated as Row).token)).appointment.id).toBe(
      r.id,
    );
  });
  it("lista de espera exige consentimento e registra interesse", async () => {
    const date = nextDate();
    await expect(
      joinWaitlist(
        {
          name: "Interessado",
          phone: "11955554444",
          serviceId: "cut",
          date,
          startMinute: 800,
          endMinute: 1000,
          consent: false,
        },
        db,
      ),
    ).rejects.toThrow();
    await joinWaitlist(
      {
        name: "Interessado",
        phone: "11955554444",
        serviceId: "cut",
        date,
        startMinute: 800,
        endMinute: 1000,
        consent: true,
      },
      db,
    );
    expect((await db.query("SELECT * FROM waitlist")).rows).toHaveLength(1);
  });
  it("cadastra e deduplica cliente pelo telefone", async () => {
    const a = await customer(db, {
        name: "Novo cliente",
        phone: "(11) 98888-7777",
      }),
      b = await customer(db, { name: "Outro nome", phone: "11988887777" });
    expect(a.id).toBe(b.id);
    expect(b.name).toBe("Novo cliente");
  });
  it("valida telefone brasileiro e dados mínimos", () => {
    expect(customerSchema.safeParse({ name: "A", phone: "123" }).success).toBe(
      false,
    );
    expect(
      customerSchema.safeParse({
        name: "Cliente",
        phone: "+55 (11) 99999-8888",
      }).success,
    ).toBe(true);
  });
  it("cria reserva com snapshot de serviço e link seguro", async () => {
    const r = await book(input(nextDate()), "visitor", db);
    expect(r.status).toBe("pending");
    expect(r.token.length).toBeGreaterThan(40);
    const stored = await reservation(db, r.token);
    expect(stored.appointment.total).toBe(4500);
    expect(stored.appointment.services[0].name).toBe("Corte");
  });
  it("impede reserva no passado", async () => {
    await expect(book(input(addDay(base, -1)), "visitor", db)).rejects.toThrow(
      "não está disponível",
    );
  });
  it("respeita folga semanal", async () => {
    let d = nextDate();
    while (new Date(d + "T12:00:00Z").getUTCDay() !== 0) d = addDay(d, 1);
    expect(await availability(db, d, ["cut"])).toEqual([]);
  });
  it("respeita pausa e duração de múltiplos serviços", async () => {
    const d = nextDate();
    const slots = await availability(db, d, ["cut", "beard"]);
    expect(slots).not.toContain(localDate(d, 690, zone).toISOString());
    expect(slots).not.toContain(localDate(d, 1140, zone).toISOString());
  });
  it("rejeita datas e serviços inválidos", async () => {
    await expect(availability(db, "data", ["cut"])).rejects.toThrow(
      "Data inválida",
    );
    await expect(availability(db, nextDate(), ["missing"])).rejects.toThrow(
      "não está mais disponível",
    );
  });
  it("permite somente uma de duas reservas simultâneas", async () => {
    const d = nextDate();
    const results = await Promise.allSettled([
      book(input(d), "visitor", db),
      book(input(d, 540, { phone: "11999998888" }), "visitor", db),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
  it("rejeita sobreposição parcial e preserva intervalo adjacente", async () => {
    const d = nextDate();
    await book(input(d), "visitor", db);
    await expect(book(input(d, 555), "visitor", db)).rejects.toThrow(
      "não está disponível",
    );
    const slots = await availability(db, d, ["cut"]);
    expect(slots).toContain(localDate(d, 585, zone).toISOString());
  });
  it("o banco rejeita conflito mesmo sem passar pelo serviço", async () => {
    const d = nextDate();
    const r = await book(input(d), "visitor", db);
    await expect(
      db.query(
        "INSERT INTO schedule_occupancy(id,professional_id,block_id,start_at,end_at) SELECT $1,professional_id,NULL,start_at,end_at FROM appointments WHERE id=$2",
        [id(), r.id],
      ),
    ).rejects.toBeTruthy();
    const bid = id();
    await db.query(
      "INSERT INTO blocks(id,professional_id,start_at,end_at,reason) VALUES($1,$2,$3,$4,$5)",
      [
        bid,
        "ph",
        localDate(d, 550, zone).toISOString(),
        localDate(d, 570, zone).toISOString(),
        "Teste",
      ],
    );
    await expect(
      db.query(
        "INSERT INTO schedule_occupancy(id,professional_id,block_id,start_at,end_at) SELECT $1,professional_id,id,start_at,end_at FROM blocks WHERE id=$2",
        [id(), bid],
      ),
    ).rejects.toMatchObject({ code: "23P01" });
  });
  it("idempotência devolve mesma reserva em repetição e concorrência", async () => {
    const b = input(nextDate());
    const r = await Promise.all([
      book(b, "visitor", db),
      book(b, "visitor", db),
    ]);
    expect(r[0].id).toBe(r[1].id);
    expect(r[0].token).toBe(r[1].token);
    await expect(
      book({ ...b, name: "Outro cliente" }, "visitor", db),
    ).rejects.toThrow("outros dados");
  });
  it("cancelamento libera horário e preserva histórico", async () => {
    const d = nextDate(),
      r = await book(input(d), "visitor", db);
    await adminAction("appointment.cancel", { id: r.id }, "admin", db);
    expect(await availability(db, d, ["cut"])).toContain(
      localDate(d, 540, zone).toISOString(),
    );
    expect((await reservation(db, r.token)).appointment.status).toBe(
      "cancelled",
    );
  });
  it("remarca atomicamente, libera anterior e impede conflito", async () => {
    const d = nextDate(),
      r = await book(input(d), "visitor", db);
    await adminAction(
      "appointment.reschedule",
      { id: r.id, start: localDate(d, 600, zone).toISOString() },
      "admin",
      db,
    );
    const slots = await availability(db, d, ["cut"]);
    expect(slots).toContain(localDate(d, 540, zone).toISOString());
    expect(slots).not.toContain(localDate(d, 600, zone).toISOString());
  });
  it("bloqueio conflituoso é revertido e bloqueio válido ocupa agenda", async () => {
    const d = nextDate();
    await book(input(d), "visitor", db);
    await expect(
      adminAction(
        "block",
        {
          start: localDate(d, 550, zone).toISOString(),
          end: localDate(d, 580, zone).toISOString(),
          reason: "Pausa",
        },
        "admin",
        db,
      ),
    ).rejects.toMatchObject({ code: "23P01" });
    expect(
      (await db.query("SELECT * FROM blocks WHERE reason=$1", ["Pausa"])).rows,
    ).toHaveLength(0);
    await adminAction(
      "block",
      {
        start: localDate(d, 600, zone).toISOString(),
        end: localDate(d, 660, zone).toISOString(),
        reason: "Compromisso",
      },
      "admin",
      db,
    );
    expect(await availability(db, d, ["cut"])).not.toContain(
      localDate(d, 600, zone).toISOString(),
    );
  });
  it("transições exigem confirmação e início antes da conclusão", async () => {
    const r = await book(input(nextDate()), "visitor", db);
    await expect(
      adminAction("appointment.complete", { id: r.id }, "admin", db),
    ).rejects.toThrow();
    await adminAction("appointment.confirm", { id: r.id }, "admin", db);
    await expect(
      adminAction("appointment.complete", { id: r.id }, "admin", db),
    ).rejects.toThrow("Inicie");
    await adminAction("appointment.start", { id: r.id }, "admin", db);
    await adminAction("appointment.complete", { id: r.id }, "admin", db);
    expect((await reservation(db, r.token)).appointment.status).toBe(
      "completed",
    );
  });
  it("registra falta e libera período", async () => {
    const d = nextDate(),
      r = await book(input(d), "visitor", db);
    await adminAction("appointment.no_show", { id: r.id }, "admin", db);
    expect((await reservation(db, r.token)).appointment.status).toBe("no_show");
    expect(await availability(db, d, ["cut"])).toContain(
      localDate(d, 540, zone).toISOString(),
    );
  });
  it("alterar preço preserva valor contratado", async () => {
    const r = await book(input(nextDate()), "visitor", db);
    await adminAction(
      "service",
      {
        id: "cut",
        name: "Corte atualizado",
        description: "",
        price: 6000,
        duration: 35,
        preparation: 5,
        category: "Corte",
        active: true,
      },
      "admin",
      db,
    );
    expect((await reservation(db, r.token)).appointment.total).toBe(4500);
    await db.query("UPDATE services SET price=4500 WHERE id='cut'");
  });
  it("links inválidos e revogados não autorizam acesso", async () => {
    await expect(reservation(db, "invalido")).rejects.toThrow("inválido");
    const r = await book(input(nextDate()), "visitor", db);
    await db.query(
      "UPDATE appointments SET token_expires=now()-interval '1 day' WHERE id=$1",
      [r.id],
    );
    await expect(reservation(db, r.token)).rejects.toThrow("inválido");
  });
});
describe("Financeiro, auditoria e caixa", () => {
  it("desconto preserva o valor original e deixa rastro", async () => {
    const r = await book(input(nextDate()), "visitor", db);
    await adminAction(
      "discount",
      { id: r.id, discount: 500, reason: "Benefício autorizado" },
      "admin",
      db,
    );
    const a = (await reservation(db, r.token)).appointment;
    expect(a.total).toBe(4500);
    expect(a.discount).toBe(500);
    await expect(
      adminAction(
        "discount",
        { id: r.id, discount: 5000, reason: "Excesso" },
        "admin",
        db,
      ),
    ).rejects.toThrow("excede");
  });
  it("pagamento parcial, duplicidade e estorno respeitam saldo", async () => {
    const r = await book(input(nextDate()), "visitor", db),
      key = id();
    await adminAction(
      "payment",
      { id: r.id, amount: 2000, method: "pix", key },
      "admin",
      db,
    );
    await adminAction(
      "payment",
      { id: r.id, amount: 2000, method: "pix", key },
      "admin",
      db,
    );
    expect((await reservation(db, r.token)).appointment.paid).toBe(2000);
    await expect(
      adminAction(
        "payment",
        { id: r.id, amount: 3000, method: "cash", key: id() },
        "admin",
        db,
      ),
    ).rejects.toThrow("excede");
    await adminAction(
      "payment",
      { id: r.id, amount: 2500, method: "cash", key: id() },
      "admin",
      db,
    );
    const p = (
      await db.query(
        "SELECT id FROM payments WHERE appointment_id=$1 ORDER BY amount",
        [r.id],
      )
    ).rows[0];
    const refundKey = id();
    await adminAction(
      "refund",
      { id: p.id, amount: 500, reason: "Correção de cobrança", key: refundKey },
      "admin",
      db,
    );
    await adminAction(
      "refund",
      { id: p.id, amount: 500, reason: "Correção de cobrança", key: refundKey },
      "admin",
      db,
    );
    expect((await reservation(db, r.token)).appointment.paid).toBe(4000);
    await expect(
      adminAction(
        "refund",
        { id: p.id, amount: 2000, reason: "Teste", key: id() },
        "admin",
        db,
      ),
    ).rejects.toThrow("excede");
  });
  it("dinheiro usa inteiros e rejeita valor negativo ou fracionário", async () => {
    const r = await book(input(nextDate()), "visitor", db);
    await expect(
      adminAction(
        "payment",
        { id: r.id, amount: 1.5, method: "pix", key: id() },
        "admin",
        db,
      ),
    ).rejects.toThrow();
    await expect(
      adminAction(
        "expense",
        {
          description: "Teste",
          category: "Outros",
          amount: -100,
          date: base,
          method: "cash",
        },
        "admin",
        db,
      ),
    ).rejects.toThrow();
  });
  it("despesas alimentam resultado e há auditoria", async () => {
    await adminAction(
      "expense",
      {
        description: "Lâminas de teste",
        category: "Materiais",
        amount: 1000,
        date: base,
        method: "cash",
      },
      "admin",
      db,
    );
    const sum = await cashSummary(db, base);
    expect(sum.cashExpenses).toBe(1000);
    expect(
      (
        await db.query(
          "SELECT * FROM audit_logs WHERE action='expense.created'",
        )
      ).rows.length,
    ).toBeGreaterThan(0);
  });
  it("métricas distinguem recebimentos da agenda prevista", () => {
    const data = {
      settings: { timezone: zone },
      payments: [
        { appointment_id: "a", amount: 2000, received_at: base + "T12:00:00Z" },
      ],
      refunds: [{ amount: 500, created_at: base + "T12:00:00Z" }],
      expenses: [{ date: base, amount: 700 }],
      appointments: [
        {
          id: "a",
          start_at: base + "T12:00:00Z",
          status: "confirmed",
          total: 4500,
          discount: 0,
          paid: 1500,
          services: [],
        },
      ],
    } as unknown as Snapshot;
    const m = metrics(data, base, base);
    expect(m.received).toBe(2000);
    expect(m.net).toBe(1500);
    expect(m.result).toBe(800);
    expect(m.completed).toHaveLength(0);
    expect(m.pending).toBe(3000);
    expect(m.ticket).toBe(1500);
  });
  it("estado vazio produz indicadores zero", () => {
    const data = {
      settings: { timezone: zone },
      payments: [],
      expenses: [],
      appointments: [],
    } as unknown as Snapshot;
    expect(metrics(data, base, base).ticket).toBe(0);
    expect(metrics(data, base, base).result).toBe(0);
  });
  it("programa de fidelidade evita pontuação dupla", async () => {
    const s = await settings(db);
    await adminAction(
      "settings",
      { ...s, loyaltyVisits: 1, loyaltyBenefit: "Acabamento grátis" },
      "admin",
      db,
    );
    const r = await book(input(nextDate()), "visitor", db);
    for (const a of ["confirm", "start", "complete"])
      await adminAction("appointment." + a, { id: r.id }, "admin", db);
    await expect(
      adminAction("appointment.complete", { id: r.id }, "admin", db),
    ).rejects.toThrow();
    const c = (await reservation(db, r.token)).appointment.customer_id;
    expect(
      (
        await db.query(
          "SELECT * FROM loyalty_transactions WHERE appointment_id=$1",
          [r.id],
        )
      ).rows,
    ).toHaveLength(1);
    await adminAction("loyalty.redeem", { id: c }, "admin", db);
    await expect(
      adminAction("loyalty.redeem", { id: c }, "admin", db),
    ).rejects.toThrow("suficientes");
  });
  it("hash de senha valida sem guardar texto puro", () => {
    const p = passwordHash("senha-forte-123");
    expect(p).not.toContain("senha-forte");
    expect(verifyPassword("senha-forte-123", p)).toBe(true);
    expect(verifyPassword("errada", p)).toBe(false);
  });
  it("configurações rejeitam fuso e expediente inválidos", async () => {
    const s = await settings(db);
    expect(
      settingsSchema.safeParse({ ...s, timezone: "invalid" }).success,
    ).toBe(false);
    expect(settingsSchema.safeParse({ ...s, closing: 400 }).success).toBe(
      false,
    );
  });
  it("fechamento preserva totais, exige justificativa e impede alteração retroativa", async () => {
    await expect(
      adminAction(
        "cash",
        { date: base, opening: 10000, withdrawals: 0, counted: 0, notes: "" },
        "admin",
        db,
      ),
    ).rejects.toThrow("Justifique");
    await adminAction(
      "cash",
      {
        date: base,
        opening: 10000,
        withdrawals: 0,
        counted: 0,
        notes: "Valor retirado para conferência",
      },
      "admin",
      db,
    );
    await expect(
      adminAction(
        "cash",
        { date: base, opening: 0, withdrawals: 0, counted: 0, notes: "" },
        "admin",
        db,
      ),
    ).rejects.toThrow("fechado");
    await expect(
      adminAction(
        "expense",
        {
          description: "Ajuste retroativo",
          category: "Outros",
          amount: 100,
          date: base,
          method: "cash",
        },
        "admin",
        db,
      ),
    ).rejects.toThrow("fechado");
    const cash = (
      await db.query("SELECT * FROM cash_sessions WHERE date=$1", [base])
    ).rows[0];
    expect(cash.counted).toBe(0);
    expect(cash.summary.received).toBeGreaterThan(0);
    await adminAction(
      "cash.adjust",
      { id: cash.id, amount: 1000, reason: "Correção na conferência física" },
      "admin",
      db,
    );
    expect(
      (
        await db.query(
          "SELECT * FROM cash_adjustments WHERE cash_session_id=$1",
          [cash.id],
        )
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await db.query("SELECT counted FROM cash_sessions WHERE id=$1", [
          cash.id,
        ])
      ).rows[0].counted,
    ).toBe(0);
  });
});
