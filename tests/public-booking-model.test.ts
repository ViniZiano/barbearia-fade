import { describe, it, expect } from "vitest";
import {
  formatBookingPhone,
  slotPeriods,
  calendarMonth,
  shiftMonth,
  weekContaining,
} from "../src/lib/public-booking-model";
import { phoneSchema } from "../src/lib/schemas";
describe("agendamento público", () => {
  it("formata celular, fixo e código do Brasil sem aceitar DDD inválido", () => {
    expect(formatBookingPhone("+55 81 99999-1234")).toBe("(81) 99999-1234");
    expect(formatBookingPhone("8133331234")).toBe("(81) 3333-1234");
    expect(phoneSchema.parse(formatBookingPhone("81999991234"))).toBe(
      "81999991234",
    );
    expect(
      phoneSchema.safeParse(formatBookingPhone("20999991234")).success,
    ).toBe(false);
    expect(
      phoneSchema.safeParse(formatBookingPhone("81999991234567")).success,
    ).toBe(false);
  });
  it("agrupa somente horários retornados pelo backend no fuso da barbearia", () => {
    const slots = [
      "2026-11-16T21:00:00Z",
      "2026-11-16T15:00:00Z",
      "2026-11-16T14:45:00Z",
    ];
    expect(slotPeriods(slots, "America/Recife")).toEqual([
      { name: "Manhã", slots: [slots[2]] },
      { name: "Tarde", slots: [slots[1]] },
      { name: "Noite", slots: [slots[0]] },
    ]);
    expect(slotPeriods([slots[0]], "America/Recife")).toEqual([
      { name: "Noite", slots: [slots[0]] },
    ]);
    expect(slotPeriods([], "America/Recife")).toEqual([]);
  });
  it("calendário respeita ano bissexto, virada do ano e semanas limitadas a hoje", () => {
    expect(calendarMonth("2028-02").days).toHaveLength(29);
    expect(calendarMonth("2026-11").offset).toBe(6);
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(weekContaining("2026-11-23", "2026-11-15")).toBe("2026-11-22");
    expect(weekContaining("2026-11-14", "2026-11-15")).toBe("2026-11-15");
  });
});
