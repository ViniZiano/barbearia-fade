import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { addDay, dayKey } from "../src/lib/time";
async function login(page: import("@playwright/test").Page) {
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(
    page.getByRole("heading", { name: "Visão geral", exact: true }),
  ).toBeVisible();
}
test.beforeEach(async ({ request }) => {
  const r = await request.get("/api/public");
  expect(
    (await r.json()).demo,
    "E2E deve executar somente em demonstração",
  ).toBe(true);
});
test("acessibilidade básica do painel e agendamento", async ({ page }) => {
  await login(page);
  let r = await new AxeBuilder({ page }).analyze();
  expect(
    r.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.goto("/agendar");
  await expect(
    page.getByRole("button", { name: /Corte masculino/ }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  r = await new AxeBuilder({ page }).analyze();
  expect(
    r.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
});
test("proteção da API e origem de mutações", async ({ request }) => {
  expect((await request.get("/api/snapshot")).status()).toBe(401);
  expect(
    (
      await request.post("/api/action", { data: { action: "settings" } })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/login", {
        headers: {
          Origin: process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3110",
        },
        data: { email: "nobody@example.invalid", password: "wrong" },
      })
    ).status(),
  ).toBe(401);
  expect((await request.get("/api/reservation?token=invalid")).status()).toBe(
    404,
  );
});
test("dashboard, cadastro de cliente, telas e visual desktop", async ({
  page,
}) => {
  await login(page);
  await page.screenshot({
    path: "docs/screenshots/dashboard-desktop.png",
    fullPage: true,
  });
  await page.goto("/admin/clientes");
  await page
    .getByRole("button", { name: "Cadastrar cliente", exact: true })
    .click();
  await page.getByLabel("Nome completo").fill("Cliente Fictício E2E");
  await page.getByLabel("WhatsApp com DDD").fill("11900009999");
  await page.getByRole("button", { name: "Salvar registro" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.goto("/admin/clientes");
  await page
    .getByRole("textbox", { name: "Buscar cliente" })
    .fill("Cliente Fictício E2E");
  await expect(
    page.locator(".customer-open").filter({ hasText: "Cliente Fictício E2E" }),
  ).toBeVisible();
  for (const path of [
    "agenda",
    "financeiro",
    "servicos",
    "relatorios",
    "configuracoes",
    "fidelidade",
    "notificacoes",
  ]) {
    await page.goto("/admin/" + path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Carregando seu espaço…")).not.toBeVisible();
  }
  await page.goto("/admin/agenda");
  await page.getByRole("button", { name: "Semana", exact: true }).click();
  await expect(page.locator(".pocket-week .compact-day")).toHaveCount(7);
  await page.screenshot({
    path: "docs/screenshots/agenda-semana.png",
    fullPage: true,
  });
});
test("reserva pública persistida aparece no painel, conclui e recebe pagamento", async ({
  page,
  context,
}) => {
  await page.goto("/agendar");
  await page.getByRole("button", { name: /Corte masculino/ }).click();
  await page
    .getByRole("button", { name: "Escolher horário", exact: true })
    .click();
  let date = addDay(dayKey(), 7);
  while (new Date(date + "T12:00:00Z").getUTCDay() === 0)
    date = addDay(date, 1);
  await page.getByRole("button", { name: "Escolher outra data" }).click();
  await page.getByRole("textbox", { name: "Data do atendimento" }).fill(date);
  await expect(page.getByText("Carregando seu espaço…")).not.toBeVisible();
  await page.locator(".public-slots .slot").first().click();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  const name = "Reserva Fictícia " + Date.now().toString().slice(-6);
  await page.getByLabel("Nome completo", { exact: true }).fill(name);
  await page.getByLabel("WhatsApp com DDD").fill("11900008888");
  await page.getByRole("button", { name: "Revisar agendamento" }).click();
  await page
    .getByRole("button", { name: "Confirmar horário", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Reserva recebida!" }),
  ).toBeVisible();
  await page.screenshot({
    path: "docs/screenshots/reserva-confirmacao.png",
    fullPage: true,
  });
  const manage = page.getByRole("link", { name: "Ver minha reserva" });
  const href = await manage.getAttribute("href");
  await manage.click();
  await expect(page.locator(".manage-reservation")).toContainText("Pendente");
  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.locator(".history-item").first()).toBeVisible();
  await login(page);
  await page.goto("/admin/agendamentos");
  await page.getByRole("textbox", { name: "Data da agenda" }).fill(date);
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(name) }).click();
  for (const label of [
    "Confirmar reserva",
    "Iniciar atendimento",
    "Finalizar atendimento",
  ]) {
    await page
      .locator(".context-panel")
      .getByRole("button", { name: label, exact: true })
      .click();
  }
  await expect(
    page.getByRole("dialog", { name: "Atendimento finalizado" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirmar recebimento" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.goto(href!);
  await expect(page.locator(".manage-reservation")).toContainText("Concluído");
  await expect(page.locator("dd").filter({ hasText: "R$ 0,00" })).toBeVisible();
});
test("mobile sem scroll horizontal, modal, teclado e navegação", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await expect(page.locator(".mobile-nav")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "docs/screenshots/dashboard-mobile.png",
    fullPage: true,
  });
  await page.goto("/admin/agenda");
  await page.getByRole("button", { name: "Adicionar encaixe" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.goto("/agendar");
  await page.screenshot({
    path: "docs/screenshots/agendamento-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("falha de rede não apresenta reserva confirmada", async ({ page }) => {
  await page.goto("/agendar");
  await expect(
    page.getByRole("button", { name: /Corte masculino/ }),
  ).toBeVisible();
  await page.route("**/api/slots?**", (route) => route.abort("failed"));
  await page.getByRole("button", { name: /Corte masculino/ }).click();
  await page
    .getByRole("button", { name: "Escolher horário", exact: true })
    .click();
  await expect(page.locator(".error[role=alert]")).toContainText("Sem conexão");
  await expect(
    page.getByRole("button", { name: "Continuar", exact: true }),
  ).toBeDisabled();
});
