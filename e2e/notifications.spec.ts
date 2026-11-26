import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { dayKey, addDay } from "../src/lib/time";
const origin = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3110";
let serial = 0;
const read = (page: Page) =>
  page.request.get("/api/notifications").then((r) => r.json());
const bell = (page: Page) =>
  page.getByRole("button", { name: /^Notificações/ });
const panel = (page: Page) =>
  page.getByRole("dialog", { name: "Notificações", exact: true });
async function create(
  page: Page,
  name = "Cliente aviso " + ++serial,
  offset = 37,
) {
  const info = await (await page.request.get("/api/public")).json();
  const service = info.services.find((s: any) => s.name === "Corte masculino");
  let date = addDay(dayKey(new Date(), info.settings.timezone), offset),
    slots: string[] = [];
  for (let i = 0; i < 7; i++) {
    slots = (
      await (
        await page.request.get(`/api/slots?date=${date}&services=${service.id}`)
      ).json()
    ).slots;
    if (slots.length) break;
    date = addDay(date, 1);
  }
  const input = {
    name,
    phone: "819" + String((Date.now() % 10000000) + serial++).padStart(8, "0"),
    email: "",
    serviceIds: [service.id],
    start: slots[0],
    key: randomUUID(),
  };
  const response = await page.request.post("/api/book", {
    headers: { Origin: origin },
    data: input,
  });
  expect(response.ok(), await response.text()).toBe(true);
  return { ...(await response.json()), date, serviceId: service.id, input };
}
async function scan(page: Page) {
  const result = await new AxeBuilder({ page }).analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
}
async function capture(page: Page, label: string) {
  for (const [device, width, height] of [
    ["desktop", 1440, 1000],
    ["mobile", 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await panel(page)
      .locator('[class*="scroll"]')
      .evaluate((el) => {
        el.scrollTop = 0;
      });
    await page.screenshot({
      path: `docs/screenshots/notificacoes-${label}-${device}.png`,
    });
  }
}
test.beforeEach(async ({ page, request }) => {
  expect((await (await request.get("/api/public")).json()).demo).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(page.locator(".product-home")).toBeVisible();
  await expect(bell(page)).toBeVisible();
  const initial = await read(page);
  await expect(bell(page)).toHaveAccessibleName(
    initial.unread
      ? `Notificações, ${initial.unread} não ${initial.unread === 1 ? "lida" : "lidas"}`
      : "Notificações",
  );
});
test("reserva real atualiza contador sem recarregar e abre contexto com leitura persistente", async ({
  page,
}) => {
  await page.clock.install({ time: new Date() });
  await page.reload();
  const ready = await read(page);
  await expect(bell(page)).toHaveAccessibleName(
    ready.unread
      ? `Notificações, ${ready.unread} não ${ready.unread === 1 ? "lida" : "lidas"}`
      : "Notificações",
  );
  await page.evaluate(
    () => ((window as any).__notificationMarker = "sem-reload"),
  );
  const before = await read(page),
    a = await create(page, "Lucas central");
  await page.request.post("/api/book", {
    headers: { Origin: origin },
    data: a.input,
  });
  await page.clock.fastForward(20001);
  await expect(bell(page)).toHaveAccessibleName(
    `Notificações, ${before.unread + 1} não lidas`,
  );
  expect(await page.evaluate(() => (window as any).__notificationMarker)).toBe(
    "sem-reload",
  );
  await bell(page).click();
  const row = panel(page)
    .locator("[data-notification-id]")
    .filter({ hasText: "Lucas central" });
  await expect(row).toContainText("Corte masculino");
  await row.getByRole("button").first().click();
  await expect(
    page.getByRole("dialog", { name: "Atendimento", exact: true }),
  ).toContainText("Lucas central");
  await expect(
    page
      .getByRole("dialog", { name: "Atendimento", exact: true })
      .getByRole("button", { name: "Confirmar reserva", exact: true }),
  ).toBeVisible();
  const saved = await read(page);
  expect(
    saved.items.filter((n: any) => n.appointment_id === a.id),
  ).toHaveLength(1);
  expect(saved.items.find((n: any) => n.appointment_id === a.id).read).toBe(
    true,
  );
  await page.reload();
  await bell(page).click();
  await expect(
    panel(page)
      .locator("[data-notification-id]")
      .filter({ hasText: "Lucas central" })
      .getByLabel("Não lida"),
  ).toHaveCount(0);
});
test("remarcações agrupam sem esconder histórico e cancelamento gera aviso separado", async ({
  page,
}) => {
  const a = await create(page, "Lucas remarcou");
  const slots = (
    await (
      await page.request.get(
        `/api/slots?date=${a.date}&services=${a.serviceId}&exclude=${a.id}`,
      )
    ).json()
  ).slots;
  for (const start of [slots[3], slots[6], slots[9]]) {
    const r = await page.request.post("/api/reservation", {
      headers: { Origin: origin },
      data: { token: a.token, action: "reschedule", start },
    });
    expect(r.ok(), await r.text()).toBe(true);
  }
  const data = await read(page),
    n = data.items.find(
      (n: any) => n.appointment_id === a.id && n.kind === "booking_rescheduled",
    );
  expect(n.event_count).toBe(3);
  await bell(page).click();
  const row = panel(page).locator(`[data-notification-id="${n.id}"]`);
  await expect(row).toContainText("3 alterações");
  await row.getByRole("button", { name: /Ver histórico/ }).click();
  await expect(row.locator("time")).toHaveCount(4);
  await scan(page);
  await capture(page, "historico");
  await page.setViewportSize({ width: 390, height: 844 });
  await row.getByRole("button", { name: /Ocultar/ }).click();
  const response = await page.request.post("/api/reservation", {
    headers: { Origin: origin },
    data: { token: a.token, action: "cancel" },
  });
  expect(response.ok()).toBe(true);
  await page.keyboard.press("Escape");
  await bell(page).click();
  await expect(panel(page)).toContainText("Agendamento cancelado");
  await expect(panel(page)).toContainText("Horário liberado");
  const after = await read(page);
  expect(
    after.items.filter(
      (n: any) => n.appointment_id === a.id && n.kind === "booking_cancelled",
    ),
  ).toHaveLength(1);
  expect(
    after.items.filter(
      (n: any) => n.appointment_id === a.id && n.kind === "booking_rescheduled",
    ),
  ).toHaveLength(1);
});
test("marcar todas, arquivar e restaurar persistem sem remover registros operacionais", async ({
  page,
}) => {
  const a = await create(page, "Aviso para arquivar");
  await bell(page).click();
  await panel(page)
    .getByRole("button", { name: "Marcar todas como lidas" })
    .click();
  await expect(panel(page)).toContainText("0 não lidas");
  const n = (await read(page)).items.find(
    (n: any) => n.appointment_id === a.id,
  );
  await panel(page)
    .locator(`[data-notification-id="${n.id}"]`)
    .getByRole("button", { name: /Arquivar:/ })
    .click();
  await expect(
    panel(page).locator(`[data-notification-id="${n.id}"]`),
  ).toHaveCount(0);
  await page.reload();
  await bell(page).click();
  await panel(page)
    .getByRole("button", { name: "Arquivadas", exact: true })
    .click();
  await expect(
    panel(page).locator(`[data-notification-id="${n.id}"]`),
  ).toBeVisible();
  await panel(page)
    .locator(`[data-notification-id="${n.id}"]`)
    .getByRole("button", { name: /Restaurar:/ })
    .click();
  await panel(page)
    .getByRole("button", { name: "Voltar às notificações" })
    .click();
  await expect(
    panel(page).locator(`[data-notification-id="${n.id}"]`),
  ).toBeVisible();
  const before = await (await page.request.get("/api/snapshot")).json();
  let current = await read(page);
  while (current.items.length) {
    for (const n of current.items) {
      const r = await page.request.post("/api/notifications", {
        headers: { Origin: origin },
        data: { operation: "archive", id: n.id, revision: n.event_count },
      });
      expect(r.ok()).toBe(true);
    }
    current = await read(page);
  }
  await page.keyboard.press("Escape");
  await bell(page).click();
  await expect(panel(page)).toContainText("Você está em dia.");
  await expect(panel(page)).toContainText("Nenhuma notificação nova.");
  await capture(page, "vazio");
  const after = await (await page.request.get("/api/snapshot")).json();
  expect(after.appointments.length).toBe(before.appointments.length);
  expect(after.payments.length).toBe(before.payments.length);
});
test("lista extensa pagina, preserva contagem real e funciona em desktop e mobile", async ({
  page,
}) => {
  for (let i = 0; i < 25; i++) await create(page, "Agenda volume " + i, 47);
  await bell(page).click();
  await expect(panel(page).locator("[data-notification-id]")).toHaveCount(20);
  await panel(page).getByRole("button", { name: "Carregar mais" }).click();
  await expect(panel(page).locator("[data-notification-id]")).toHaveCount(25);
  const current = await read(page);
  await expect(panel(page)).toContainText(`${current.unread} não lidas`);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const bounds = await panel(page).boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await scan(page);
  }
  await capture(page, "after");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(bell(page)).toBeFocused();
});
test("falha de conexão é explícita, acesso exige sessão e teclado permanece no painel", async ({
  page,
  request,
}) => {
  expect((await request.get("/api/notifications")).status()).toBe(401);
  expect(
    (await request.get("/api/notifications/history?id=invalid")).status(),
  ).toBe(401);
  expect(
    (
      await request.post("/api/notifications", {
        headers: { Origin: origin },
        data: { operation: "read_all", before: new Date().toISOString() },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await page.request.post("/api/notifications", {
        headers: { Origin: "https://invalid.example" },
        data: { operation: "read_all", before: new Date().toISOString() },
      })
    ).status(),
  ).toBe(403);
  await page.route("**/api/notifications?**", (r) => r.abort("failed"));
  await bell(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("Sem conexão");
  await page.unroute("**/api/notifications?**");
  await panel(page).getByRole("button", { name: "Tentar atualizar" }).click();
  await expect(panel(page).getByRole("alert")).toHaveCount(0);
  await panel(page).focus();
  await page.keyboard.press("Shift+Tab");
  expect(
    await page.evaluate(
      () => document.activeElement?.closest('[role="dialog"]') !== null,
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await bell(page).click();
  await page.mouse.click(100, 200);
  await expect(panel(page)).toHaveCount(0);
  await expect(bell(page)).toBeFocused();
  await page.route("**/api/notifications?**", (route) => route.abort("failed"));
  await page.reload();
  await bell(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("Sem conexão");
  await expect(panel(page)).toContainText(
    "Não foi possível carregar os avisos.",
  );
  await expect(panel(page)).not.toContainText("Você está em dia.");
  await page.unroute("**/api/notifications?**");
  await panel(page).getByRole("button", { name: "Tentar atualizar" }).click();
  await expect(panel(page).getByRole("alert")).toHaveCount(0);
});
test("preferência de lembrete é opcional e persiste no servidor", async ({
  page,
}) => {
  await bell(page).click();
  await panel(page)
    .getByText("Preferências de avisos", { exact: true })
    .click();
  await expect(panel(page).getByLabel("Lembrar atendimento")).toHaveValue("0");
  await panel(page).getByLabel("Lembrar atendimento").selectOption("15");
  await expect.poll(async () => (await read(page)).upcomingMinutes).toBe(15);
  await page.reload();
  await bell(page).click();
  await panel(page)
    .getByText("Preferências de avisos", { exact: true })
    .click();
  await expect(panel(page).getByLabel("Lembrar atendimento")).toHaveValue("15");
  await panel(page).getByLabel("Lembrar atendimento").selectOption("0");
  await expect.poll(async () => (await read(page)).upcomingMinutes).toBe(0);
});
