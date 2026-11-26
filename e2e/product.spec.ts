import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { dayKey, addDay, localDate } from "../src/lib/time";
const origin = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3110";
const read = (page: Page) =>
  page.request.get("/api/snapshot").then((r) => r.json());
const future = (today: string, offset: number) => {
  let d = addDay(today, offset);
  while (new Date(d + "T12:00:00Z").getUTCDay() === 0) d = addDay(d, 1);
  return d;
};
async function scan(page: Page) {
  const result = await new AxeBuilder({ page }).analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
}
test.beforeEach(async ({ page, request }) => {
  expect((await (await request.get("/api/public")).json()).demo).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(page.locator(".product-home")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("Início inicia e finaliza diretamente, limita próximos e divide pagamento sem duplicar", async ({
  page,
}) => {
  const before = await read(page),
    target = before.appointments.find(
      (a: any) => a.status === "confirmed" && a.attendance === "not_started",
    );
  expect(target).toBeTruthy();
  await page.clock.install({
    time: new Date(new Date(target.start_at).getTime() - 5 * 60000),
  });
  await page.goto("/admin");
  await expect(page.locator(".home-next")).toContainText(target.customer_name);
  expect(await page.locator(".upcoming-row").count()).toBeLessThanOrEqual(3);
  await page.screenshot({
    path: "docs/screenshots/produto-home-manhã-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Iniciar atendimento", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Finalizar atendimento", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await scan(page);
  await page.screenshot({
    path: "docs/screenshots/produto-atual-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: "docs/screenshots/produto-atual-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  let requests = 0;
  await page.route("**/api/action", async (route) => {
    if (route.request().postDataJSON().action === "payment.split") requests++;
    await route.continue();
  });
  await page
    .getByRole("button", { name: "Finalizar atendimento", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Atendimento finalizado" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Como o cliente pagou?" }),
  ).toBeVisible();
  await page.getByText("Dividir entre duas formas", { exact: true }).click();
  await page.getByLabel("Primeira parte (R$)").fill("10,00");
  await scan(page);
  await page.screenshot({
    path: "docs/screenshots/produto-pagamento-mobile.png",
    fullPage: true,
  });
  await page.locator(".payment-flow").evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const after = await read(page),
    parts = after.payments.filter((p: any) => p.appointment_id === target.id);
  expect(parts).toHaveLength(2);
  expect(parts.map((p: any) => p.method).sort()).toEqual(["cash", "pix"]);
  expect(parts.reduce((n: number, p: any) => n + p.amount, 0)).toBe(
    target.total - target.discount - target.paid,
  );
  expect(requests).toBe(1);
});

test("desktop permite percorrer fichas sem fechar e protege formulário não salvo no mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/admin/clientes");
  const data = await read(page),
    first = data.customers[0],
    second = data.customers[1];
  await page
    .locator(".contact-row")
    .filter({ has: page.getByText(first.name, { exact: true }) })
    .click();
  await expect(
    page.getByRole("region", { name: "Cliente", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".app-main")).not.toHaveAttribute("inert");
  await page
    .locator(".contact-row")
    .filter({ has: page.getByText(second.name, { exact: true }) })
    .click();
  await expect(page.locator(".client-context h2").first()).toHaveText(
    second.name,
  );
  await expect(page.locator(".docked-panel")).toHaveCount(1);
  await scan(page);
  await page.screenshot({
    path: "docs/screenshots/produto-ficha-desktop.png",
    fullPage: true,
  });
  await page
    .locator(".client-context")
    .getByText("Dados e outras ações", { exact: true })
    .click();
  await page
    .getByRole("button", { name: "Editar contato e observações" })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Nome completo").fill(second.name + " editado");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("group", { name: "Alterações não salvas" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Continuar editando", exact: true })
    .click();
  await expect(page.getByLabel("Nome completo")).toHaveValue(
    second.name + " editado",
  );
  await page.keyboard.press("Escape");
  await scan(page);
  await page.screenshot({
    path: "docs/screenshots/produto-formulario-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Descartar alterações", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    (await read(page)).customers.find((c: any) => c.id === second.id).name,
  ).toBe(second.name);
});

test("intervalo livre abre bloqueio contextual com início e duração reais", async ({
  page,
}) => {
  const before = await read(page),
    date = future(before.today, 29);
  await page.goto("/admin/agenda");
  await page.getByRole("textbox", { name: "Data da agenda" }).fill(date);
  await page.getByText("Horários livres", { exact: true }).click();
  await expect(page.locator(".free-interval").first()).toBeVisible();
  expect(await page.locator(".free-interval").count()).toBeLessThan(10);
  await page.locator(".free-interval").first().getByRole("button").click();
  await expect(
    page.getByRole("dialog").getByLabel("Início", { exact: true }),
  ).toHaveValue("09:00");
  await expect(page.locator(".block-duration-note")).toContainText("180 min");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Bloquear horário", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const block = (await read(page)).blocks.find(
    (b: any) => !before.blocks.some((old: any) => old.id === b.id),
  );
  expect(
    new Date(block.end_at).getTime() - new Date(block.start_at).getTime(),
  ).toBe(180 * 60000);
  await page.getByText(/^Bloqueios/).click();
  await page.locator(".block-list-item").filter({ hasText: "Pausa" }).click();
  await page
    .getByRole("button", { name: "Remover bloqueio e liberar horário" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("comparação mensal e clientes frequentes usam registros e respeitam privacidade", async ({
  page,
}) => {
  await page.goto("/admin/gestao?area=relatorios");
  await page.getByText("Comparar meses", { exact: true }).click();
  await expect(
    page.getByRole("table", { name: "Comparação mensal" }),
  ).toBeVisible();
  await expect(page.locator(".comparison-table")).not.toContainText(/R\$\s*\d/);
  await page
    .getByRole("button", { name: "Mostrar valores", exact: true })
    .click();
  await expect(page.locator(".comparison-table")).toContainText(/R\$\s*\d/);
  await page
    .getByText("Clientes frequentes no período", { exact: true })
    .click();
  await expect(page.locator(".repeat-client").first()).toBeVisible();
  await scan(page);
  await page.screenshot({
    path: "docs/screenshots/produto-relatorios-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Ocultar valores", exact: true })
    .click();
  await expect(page.locator(".comparison-table")).not.toContainText(/R\$\s*\d/);
});

test("reserva pública em quatro etapas aparece automaticamente sem recarregar a Agenda", async ({
  page,
  browser,
}) => {
  const data = await read(page),
    date = future(data.today, 31);
  await page.clock.install({ time: new Date() });
  await page.goto("/admin/agenda");
  await page.getByRole("textbox", { name: "Data da agenda" }).fill(date);
  await page.evaluate(() => {
    (window as any).__pageMarker = "agenda-sem-reload";
  });
  const visitor = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const publicPage = await visitor.newPage();
  try {
    await publicPage.goto(origin + "/agendar");
    await publicPage.getByRole("button", { name: /Corte masculino/ }).click();
    await scan(publicPage);
    await publicPage.screenshot({
      path: "docs/screenshots/produto-publico-servico.png",
      fullPage: true,
    });
    await publicPage
      .getByRole("button", { name: "Escolher horário", exact: true })
      .click();
    await publicPage
      .getByRole("button", { name: "Escolher outra data" })
      .click();
    await publicPage
      .getByRole("textbox", { name: "Data do atendimento" })
      .fill(date);
    await publicPage.locator(".public-slots .slot").first().click();
    await scan(publicPage);
    await publicPage.screenshot({
      path: "docs/screenshots/produto-publico-horario.png",
      fullPage: true,
    });
    await publicPage
      .getByRole("button", { name: "Continuar", exact: true })
      .click();
    await publicPage
      .getByLabel("Nome completo", { exact: true })
      .fill("Jornada pública produto");
    await publicPage.getByLabel("WhatsApp com DDD").fill("11900007773");
    await scan(publicPage);
    await publicPage.screenshot({
      path: "docs/screenshots/produto-publico-dados.png",
      fullPage: true,
    });
    await publicPage
      .getByRole("button", { name: "Revisar agendamento", exact: true })
      .click();
    await scan(publicPage);
    await publicPage.screenshot({
      path: "docs/screenshots/produto-publico-revisao.png",
      fullPage: true,
    });
    await publicPage
      .getByRole("button", { name: "Confirmar horário", exact: true })
      .click();
    await expect(
      publicPage.getByRole("heading", { name: "Reserva recebida!" }),
    ).toBeVisible();
    await scan(publicPage);
    await publicPage.screenshot({
      path: "docs/screenshots/produto-publico-comprovante.png",
      fullPage: true,
    });
    await page.clock.fastForward(30001);
    await expect(
      page.getByRole("button", { name: /Jornada pública produto/ }),
    ).toBeVisible();
    expect(await page.evaluate(() => (window as any).__pageMarker)).toBe(
      "agenda-sem-reload",
    );
    const after = await read(page);
    expect(
      after.appointments.filter((a: any) => a.phone === "11900007773"),
    ).toHaveLength(1);
  } finally {
    await visitor.close();
  }
});

test("configurações não perdem alterações ao navegar e preservam o fuso existente", async ({
  page,
}) => {
  const before = await read(page);
  await page.goto("/admin/gestao?area=configuracoes");
  await expect(page.getByLabel("Fuso horário")).toHaveValue(
    before.settings.timezone,
  );
  await page.getByLabel("Nome da barbearia").fill("Nome ainda não salvo");
  await page
    .getByRole("navigation", { name: "Navegação inferior" })
    .getByRole("link", { name: "Agenda", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Alterações não salvas" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Continuar editando", exact: true })
    .click();
  await expect(page.getByLabel("Nome da barbearia")).toHaveValue(
    "Nome ainda não salvo",
  );
  await expect(page).toHaveURL(origin + "/admin/gestao?area=configuracoes");
  expect((await read(page)).settings.name).toBe(before.settings.name);
  await page
    .getByRole("navigation", { name: "Navegação inferior" })
    .getByRole("link", { name: "Agenda", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Descartar e sair", exact: true })
    .click();
  await expect(page).toHaveURL(origin + "/admin/agenda");
  expect((await read(page)).settings.name).toBe(before.settings.name);
});
