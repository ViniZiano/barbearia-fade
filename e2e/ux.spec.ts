import { test, expect, type Page, type Locator } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { addDay, dayKey } from "../src/lib/time";
const origin = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3110";
async function login(page: Page) {
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(
    page.getByRole("heading", { name: "Visão geral", exact: true }),
  ).toBeVisible();
}
async function state(page: Page) {
  return page.evaluate(async () => await (await fetch("/api/snapshot")).json());
}
async function command(page: Page, action: string, payload: unknown) {
  const r = await page.request.post("/api/action", {
    headers: { Origin: origin },
    data: { action, payload },
  });
  expect(r.ok(), await r.text()).toBe(true);
}
function nextDay(offset = 12) {
  let d = addDay(dayKey(), offset);
  while (new Date(d + "T12:00:00Z").getUTCDay() === 0) d = addDay(d, 1);
  return d;
}
test.beforeEach(async ({ page, request }) => {
  expect((await (await request.get("/api/public")).json()).demo).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
});
test("remarcação e cancelamento permanecem na Agenda e usam o servidor", async ({
  page,
}) => {
  const data = await state(page),
    service = data.services.find(
      (s: any) => s.active && s.category === "Corte",
    ),
    date = nextDay(22),
    slots = (
      await (
        await page.request.get(`/api/slots?date=${date}&services=${service.id}`)
      ).json()
    ).slots;
  const response = await page.request.post("/api/book", {
    headers: { Origin: origin },
    data: {
      name: "Teste de contexto na agenda",
      phone: "11900006666",
      email: "",
      serviceIds: [service.id],
      start: slots[0],
      key: crypto.randomUUID(),
      source: "manual",
    },
  });
  expect(response.ok()).toBe(true);
  const booking = await response.json();
  await page.goto("/admin/agenda");
  await page.getByRole("textbox", { name: "Data da agenda" }).fill(date);
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await page
    .getByRole("button", { name: /Teste de contexto na agenda/ })
    .click();
  await page.getByRole("button", { name: "Remarcar", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.locator(".action-form .slot").nth(1).click();
  await page.getByRole("button", { name: "Salvar registro" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(
    (await state(page)).appointments.find((a: any) => a.id === booking.id)
      .start_at,
  ).not.toBe(booking.start);
  await expect(page).toHaveURL(origin + "/admin/agenda");
  await expect(
    page.getByRole("textbox", { name: "Data da agenda" }),
  ).toHaveValue(date);
  await page
    .getByRole("button", { name: /Teste de contexto na agenda/ })
    .click();
  await page.getByText("Mais ações e ajustes", { exact: false }).click();
  await page
    .getByRole("button", { name: "Cancelar agendamento", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirmar cancelamento" }).click();
  await expect(page.getByRole("dialog")).toContainText("Cancelado");
  expect(
    (await state(page)).appointments.find((a: any) => a.id === booking.id)
      .status,
  ).toBe("cancelled");
  await expect(page).toHaveURL(origin + "/admin/agenda");
});
test("quatro destinos e início restrito à operação diária", async ({
  page,
}) => {
  const bottom = page.getByRole("navigation", { name: "Navegação inferior" });
  await expect(bottom.getByRole("link")).toHaveText([
    "Início",
    "Agenda",
    "Clientes",
    "Gestão",
  ]);
  await expect(page.locator(".home-balance")).toContainText("Recebido hoje");
  await expect(page.locator(".home-day-counts")).toContainText(
    "Atendidos hoje",
  );
  await expect(page.locator(".home-day-counts")).toContainText(
    "Ainda agendados",
  );
  await expect(page.locator(".revenue-chart")).toHaveCount(0);
  await expect(page.locator(".stats-grid")).toHaveCount(0);
  await expect(page.locator(".pocket-home")).not.toContainText(
    "Recebido no mês",
  );
  await page.screenshot({
    path: "docs/screenshots/ux-inicio-mobile.png",
    fullPage: true,
  });
  await bottom.getByRole("link", { name: "Gestão" }).click();
  await page.getByText("Mais opções", { exact: true }).click();
  await page.getByRole("link", { name: "Serviços", exact: true }).click();
  await expect(page.locator(".service-grid")).toBeVisible();
  await page.getByText("Mais opções", { exact: true }).click();
  await page.getByRole("link", { name: "Configurações", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Salvar configurações" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/admin");
  await expect(
    page
      .getByRole("navigation", { name: "Navegação principal" })
      .getByRole("link"),
  ).toHaveText(["Início", "Agenda", "Clientes", "Gestão"]);
  await page.screenshot({
    path: "docs/screenshots/ux-inicio-desktop.png",
    fullPage: true,
  });
});
test("agendamento manual em um painel, quatro comandos e persistência", async ({
  page,
}) => {
  let actions = 0;
  const tap = async (l: Locator) => {
    actions++;
    await l.click();
  };
  const before = await state(page);
  const customer = before.customers[0];
  await page.goto("/admin/agenda");
  await tap(page.getByRole("button", { name: "Adicionar encaixe" }));
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page
    .getByRole("textbox", { name: "Buscar cliente cadastrado" })
    .fill(customer.name);
  await tap(page.locator(".quick-client-results").getByRole("button").first());
  await expect(page.getByLabel("Nome do cliente", { exact: true })).toHaveValue(
    customer.name,
  );
  await page.getByLabel("Data", { exact: true }).fill(nextDay());
  await tap(page.locator(".quick-slots .slot").first());
  await tap(page.getByRole("button", { name: "Salvar encaixe", exact: true }));
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(actions).toBe(4);
  const after = await state(page);
  expect(after.appointments.length).toBe(before.appointments.length + 1);
  const created = after.appointments.find(
    (a: any) => !before.appointments.some((b: any) => b.id === a.id),
  );
  expect(created.customer_id).toBe(customer.id);
  await page.reload();
  expect(
    (await state(page)).appointments.some((a: any) => a.id === created.id),
  ).toBe(true);
  await command(page, "appointment.cancel", { id: created.id });
});
test("bloqueio de 30 minutos usa três comandos e preserva a data da agenda", async ({
  page,
}) => {
  await page.goto("/admin/agenda");
  const date = nextDay(15);
  await page.getByRole("textbox", { name: "Data da agenda" }).fill(date);
  let actions = 0;
  const tap = async (l: Locator) => {
    actions++;
    await l.click();
  };
  await tap(page.getByText("Bloqueios", { exact: true }));
  await tap(
    page
      .locator(".agenda-side-actions")
      .getByRole("button", { name: "Bloquear horário", exact: true }),
  );
  await expect(page.getByLabel("Data do bloqueio")).toHaveValue(date);
  await page.getByLabel("Início", { exact: true }).fill("16:00");
  await tap(
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Bloquear horário", exact: true }),
  );
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(actions).toBe(3);
  const data = await state(page),
    block = data.blocks.find(
      (b: any) => b.reason === "Pausa" && dayKey(b.start_at) === date,
    );
  expect(
    new Date(block.end_at).getTime() - new Date(block.start_at).getTime(),
  ).toBe(30 * 60000);

  await page.locator(".block-list-item").filter({ hasText: "Pausa" }).click();
  await page
    .getByRole("button", { name: "Remover bloqueio e liberar horário" })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect((await state(page)).blocks.some((b: any) => b.id === block.id)).toBe(
    false,
  );
});
test("concluir abre pagamento imediato; receber depois preserva saldo; falha não gera sucesso", async ({
  page,
}) => {
  const initial = await state(page),
    target = initial.appointments.find(
      (a: any) => a.status === "confirmed" && a.attendance === "not_started",
    );
  expect(target).toBeTruthy();
  await page.clock.install({
    time: new Date(new Date(target.start_at).getTime() - 5 * 60000),
  });
  await command(page, "appointment.start", { id: target.id });
  await page.reload();
  let actions = 0;
  await page
    .getByRole("button", { name: "Finalizar atendimento", exact: true })
    .click();
  actions++;
  await expect(
    page.getByRole("dialog", { name: "Atendimento finalizado" }),
  ).toBeVisible();
  expect(
    (await state(page)).appointments.find((a: any) => a.id === target.id)
      .status,
  ).toBe("completed");
  expect(
    (await state(page)).appointments.find((a: any) => a.id === target.id).paid,
  ).toBe(target.paid);
  await page.route("**/api/action", async (route) => {
    const body = route.request().postDataJSON();
    if (body?.action === "payment")
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: "Não foi possível registrar o recebimento.",
        }),
      });
    else await route.continue();
  });
  await page.getByRole("button", { name: "Confirmar recebimento" }).click();
  await expect(page.locator(".payment-flow [role=alert]")).toContainText(
    "Não foi possível",
  );
  expect(
    (await state(page)).appointments.find((a: any) => a.id === target.id).paid,
  ).toBe(target.paid);
  await page.unroute("**/api/action");
  await page.getByRole("button", { name: "Ainda não pagou" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.goto("/admin/agenda");
  await page
    .getByRole("textbox", { name: "Data da agenda" })
    .fill(dayKey(target.start_at, initial.settings.timezone));
  await page
    .getByRole("button", { name: new RegExp(target.customer_name) })
    .click();
  await page
    .getByRole("button", { name: "Registrar pagamento", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirmar recebimento" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  const after = await state(page);
  expect(after.appointments.find((a: any) => a.id === target.id).paid).toBe(
    target.total - target.discount,
  );
});
test("conclusão e Pix em dois comandos após abrir o atendimento, sem navegação ou lançamento duplicado", async ({
  page,
}) => {
  const initial = await state(page),
    target = initial.appointments.find(
      (a: any) => a.status === "confirmed" && a.attendance === "not_started",
    );
  expect(target).toBeTruthy();
  await page.clock.install({
    time: new Date(new Date(target.start_at).getTime() - 5 * 60000),
  });
  await command(page, "appointment.start", { id: target.id });
  await page.reload();
  let actions = 0;
  const tap = async (l: Locator) => {
    actions++;
    await l.click();
  };
  await tap(
    page.getByRole("button", { name: "Finalizar atendimento", exact: true }),
  );
  await expect(
    page.getByRole("dialog", { name: "Atendimento finalizado" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Pix", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await tap(page.getByRole("button", { name: "Confirmar recebimento" }));
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(actions).toBe(2);
  await expect(page).toHaveURL(origin + "/admin");
  const after = await state(page);
  expect(
    after.payments.filter((p: any) => p.appointment_id === target.id),
  ).toHaveLength(1);
  expect(after.appointments.find((a: any) => a.id === target.id).paid).toBe(
    target.total - target.discount,
  );
});
test("cliente oferece histórico, contato, serviços e contagem de visitas", async ({
  page,
}) => {
  await page.goto("/admin/clientes");
  const snap = await state(page),
    client = snap.customers.find((c: any) =>
      snap.appointments.some(
        (a: any) => a.customer_id === c.id && a.status === "completed",
      ),
    );
  await page.getByRole("textbox", { name: "Buscar cliente" }).fill(client.name);
  await page.locator(".customer-open").filter({ hasText: client.name }).click();
  await expect(
    page.getByRole("dialog", { name: "Cliente", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".history-item").first()).toBeVisible();
  await expect(
    page.getByText("WhatsApp desativado na demonstração."),
  ).toBeVisible();
  await expect(page.locator(".client-facts")).toContainText(
    "visitas concluídas",
  );
  await expect(page.locator(".client-services")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
});
test("painel contextual mantém foco, não transborda e passa acessibilidade", async ({
  page,
}) => {
  await page.goto("/admin/agenda");
  await page.getByRole("button", { name: "Adicionar encaixe" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.screenshot({
    path: "docs/screenshots/ux-agendamento-compacto.png",
    fullPage: true,
  });
  for (const width of [320, 375, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(
        () => !!document.activeElement?.closest("[role=dialog]"),
      ),
    ).toBe(true);
  }
  const scan = await new AxeBuilder({ page }).analyze();
  expect(
    scan.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
});
