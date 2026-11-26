import { describe, expect, it } from "vitest";
import { setupChecklist } from "../src/lib/onboarding";
import type { Snapshot } from "../src/lib/types";

const snapshot = (overrides: Partial<Snapshot> = {}) =>
  ({
    demo: false,
    today: "2026-11-19",
    settings: {
      name: "Fade",
      professional: "PH",
      phone: "",
      address: "",
      timezone: "America/Recife",
      opening: 540,
      closing: 1200,
      breakStart: 720,
      breakEnd: 780,
      closedDays: [0],
      slotStep: 15,
      minNotice: 30,
      horizon: 60,
      cancellationHours: 2,
      requireConfirmation: true,
      monthlyGoal: 0,
      loyaltyVisits: 0,
      loyaltyBenefit: "",
    },
    professionals: [{ id: "ph", name: "PH", active: true }],
    services: [],
    weeklyHours: [],
    appointments: [],
    customers: [],
    payments: [],
    refunds: [],
    expenses: [],
    blocks: [],
    cash: [],
    adjustments: [],
    notifications: [],
    waitlist: [],
    audit: [],
    loyalty: [],
    gallery: [],
    capacity: {
      workingMinutes: 0,
      bookedMinutes: 0,
      blockedMinutes: 0,
      freeMinutes: 0,
      freeSlots: 0,
      serviceName: "",
      occupation: 0,
    },
    ...overrides,
  }) as Snapshot;

describe("checklist de configuração inicial", () => {
  it("deriva a conclusão dos dados salvos, sem estado de clique", () => {
    const result = setupChecklist(snapshot());
    expect(result.map(({ id, complete }) => [id, complete])).toEqual([
      ["business", false],
      ["services", false],
      ["professionals", true],
      ["hours", true],
      ["booking-link", false],
    ]);
  });

  it("conclui serviços e link somente quando há serviço ativo", () => {
    const result = setupChecklist(
      snapshot({
        settings: {
          ...snapshot().settings,
          name: "Fade Barbearia",
          phone: "81999999999",
        },
        services: [
          {
            id: "disabled",
            name: "Inativo",
            price: 4500,
            duration: 30,
            preparation: 0,
            description: "",
            category: "Corte",
            active: false,
          },
          {
            id: "corte",
            name: "Corte",
            price: 4500,
            duration: 30,
            preparation: 0,
            description: "",
            category: "Corte",
            active: true,
          },
        ],
      }),
    );
    expect(result.find((step) => step.id === "business")?.complete).toBe(true);
    expect(result.find((step) => step.id === "services")?.complete).toBe(true);
    expect(result.find((step) => step.id === "booking-link")?.complete).toBe(
      true,
    );
    expect(result.find((step) => step.id === "booking-link")?.external).toBe(
      true,
    );
  });
});
