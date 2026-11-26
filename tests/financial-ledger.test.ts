import { describe, it, expect } from "vitest";
import {
  financialDay,
  financialMetrics,
  movements,
} from "../src/lib/financial-ledger";
import type { Snapshot } from "../src/lib/types";
function fixture(): Snapshot {
  return {
    settings: { timezone: "America/Recife" },
    payments: [
      {
        id: "yesterday",
        appointment_id: "a",
        amount: 5000,
        received_at: "2026-11-15T02:59:59.999Z",
      },
      {
        id: "today",
        appointment_id: "a",
        amount: 2000,
        received_at: "2026-11-15T03:00:00.000Z",
      },
    ],
    refunds: [
      {
        id: "refund",
        payment_id: "yesterday",
        amount: 100,
        created_at: "2026-11-15T03:01:00Z",
      },
    ],
    expenses: [
      {
        id: "expense",
        amount: 300,
        date: "2026-11-15",
        created_at: "2026-11-15T03:02:00Z",
      },
      {
        id: "old-expense",
        amount: 700,
        date: "2026-11-14",
        created_at: "2026-11-15T03:03:00Z",
      },
    ],
    appointments: [],
  } as unknown as Snapshot;
}
describe("financeiro diário em Recife", () => {
  it("respeita outro fuso escolhido nas configurações", () => {
    const data = fixture();
    data.settings.timezone = "Asia/Tokyo";
    expect(financialMetrics(data, "2026-11-15", "2026-11-15").received).toBe(
      7000,
    );
  });
  it("muda de dia somente na meia-noite de Recife, mesmo após a meia-noite UTC", () => {
    expect(financialDay("2026-11-15T02:59:59.999Z")).toBe("2026-11-14");
    expect(financialDay("2026-11-15T03:00:00Z")).toBe("2026-11-15");
    expect(financialDay("2027-01-01T02:59:59Z")).toBe("2026-12-31");
    expect(financialDay("2027-01-01T03:00:00Z")).toBe("2027-01-01");
  });
  it("usa recebimentos e estornos do dia e a data financeira das despesas sem alterar as definições", () => {
    const data = fixture(),
      original = JSON.stringify(data);
    const m = financialMetrics(data, "2026-11-15", "2026-11-15");
    expect(m.received).toBe(2000);
    expect(m.returned).toBe(100);
    expect(m.net).toBe(1900);
    expect(m.expenses).toBe(300);
    expect(m.result).toBe(1600);
    expect(JSON.stringify(data)).toBe(original);
  });
  it("filtra o dia local, inclui estorno de pagamento antigo e ordena pela hora real do registro", () => {
    const rows = movements(fixture()).filter((v) => v.day === "2026-11-15");
    expect(rows.map((v) => v.id)).toEqual(["expense", "refund", "today"]);
    expect(rows.map((v) => v.amount)).toEqual([-300, -100, 2000]);
  });
  it("preserva os registros históricos ao selecionar hoje", () => {
    const data = fixture();
    expect(movements(data)).toHaveLength(5);
    expect(
      movements(data)
        .filter((v) => v.day === "2026-11-14")
        .map((v) => v.id),
    ).toEqual(["old-expense", "yesterday"]);
    expect(data.payments).toHaveLength(2);
    expect(data.expenses).toHaveLength(2);
  });
});
