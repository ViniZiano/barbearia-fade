import { describe, it, expect } from "vitest";
import {
  dailyAppointments,
  freeIntervals,
  greeting,
} from "../src/lib/operational-model";
import type { Appointment, Snapshot } from "../src/lib/types";
const booking = (
  id: string,
  start: string,
  status = "confirmed",
  attendance = "not_started",
): Appointment => ({
  id,
  customer_id: id,
  customer_name: id,
  start_at: start,
  end_at: new Date(new Date(start).getTime() + 1800000).toISOString(),
  occupied_until: new Date(new Date(start).getTime() + 2100000).toISOString(),
  status,
  attendance,
  total: 4500,
  paid: 0,
  discount: 0,
  phone: "",
  services: [],
  notes: "",
  source: "public",
});
const data = (appointments: Appointment[] = []) =>
  ({
    settings: {
      timezone: "America/Recife",
      opening: 540,
      closing: 1080,
      breakStart: 720,
      breakEnd: 780,
      closedDays: [0],
      minNotice: 0,
      horizon: 60,
    },
    appointments,
    blocks: [],
  }) as unknown as Snapshot;
describe("rotina do barbeiro", () => {
  it("não considera reserva iniciada no passado como próxima e ordena as futuras", () => {
    const snap = data([
      booking("passado", "2026-11-14T12:00:00Z"),
      booking("segundo", "2026-11-14T14:00:00Z"),
      booking("proximo", "2026-11-14T13:30:00Z"),
      booking("cancelado", "2026-11-14T13:10:00Z", "cancelled"),
    ]);
    expect(
      dailyAppointments(snap, new Date("2026-11-14T13:05:00Z")).upcoming.map(
        (a) => a.id,
      ),
    ).toEqual(["proximo", "segundo"]);
  });
  it("mantém atendimento em andamento como ação prioritária, inclusive após sua hora prevista", () => {
    const snap = data([
      booking("atual", "2026-11-14T12:00:00Z", "confirmed", "in_progress"),
      booking("proximo", "2026-11-14T14:00:00Z"),
    ]);
    expect(
      dailyAppointments(snap, new Date("2026-11-14T13:00:00Z")).next?.id,
    ).toBe("atual");
  });
  it("agenda vazia não inventa próximo atendimento", () => {
    expect(
      dailyAppointments(data(), new Date("2026-11-14T13:00:00Z")).next,
    ).toBeUndefined();
  });
  it("intervalos livres excluem duração, preparo e pausa sem criar botões para cada slot", () => {
    const snap = data([booking("a", "2026-11-14T12:00:00Z")]);
    snap.blocks = [
      { start_at: "2026-11-14T13:00:00Z", end_at: "2026-11-14T14:00:00Z" },
    ];
    const gaps = freeIntervals(
      snap,
      "2026-11-14",
      new Date("2026-11-14T11:00:00Z"),
    );
    expect(gaps.map((g) => [g.start, g.end])).toEqual([
      ["2026-11-14T12:35:00.000Z", "2026-11-14T13:00:00.000Z"],
      ["2026-11-14T14:00:00.000Z", "2026-11-14T15:00:00.000Z"],
      ["2026-11-14T16:00:00.000Z", "2026-11-14T21:00:00.000Z"],
    ]);
  });
  it("respeita antecedência, dias fechados e horizonte", () => {
    const snap = data();
    snap.settings.minNotice = 30;
    expect(
      freeIntervals(snap, "2026-11-14", new Date("2026-11-14T12:15:00Z"))[0]
        .start,
    ).toBe("2026-11-14T12:45:00.000Z");
    expect(
      freeIntervals(snap, "2026-11-15", new Date("2026-11-14T12:15:00Z")),
    ).toEqual([]);
    expect(
      freeIntervals(snap, "2027-11-14", new Date("2026-11-14T12:15:00Z")),
    ).toEqual([]);
  });
  it("saudação usa o horário da barbearia", () => {
    expect(greeting(new Date("2026-11-14T12:00:00Z"), "America/Recife")).toBe(
      "Bom dia",
    );
    expect(greeting(new Date("2026-11-14T19:00:00Z"), "America/Recife")).toBe(
      "Boa tarde",
    );
    expect(greeting(new Date("2026-11-14T23:00:00Z"), "America/Recife")).toBe(
      "Boa noite",
    );
  });
});
