import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";

test.beforeEach(async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByRole("button", { name: /Explorar demonstração/ }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(
    page.getByRole("navigation", { name: "Navegação principal" }),
  ).toBeVisible();
});

test("crescimento tem navegação, estados vazios e layout responsivo nos dois temas", async ({
  page,
}) => {
  await fs.mkdir("docs/screenshots/crescimento", { recursive: true });
  for (const theme of ["dark", "light"]) {
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 });
      await page.evaluate((t) => {
        localStorage.setItem("ph-theme", t);
        document.documentElement.dataset.theme = t;
      }, theme);
      await page.goto("/admin/gestao?area=crescimento");
      await expect(
        page.getByRole("heading", { name: "Seu negócio, um passo à frente." }),
      ).toBeVisible();
      await expect(page.getByText("Clientes para reconectar")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: `docs/screenshots/crescimento/visao-${theme}-${width}.png`,
        fullPage: true,
      });
    }
  }
  for (const tab of ["retorno", "agenda", "pacotes", "equipe", "automacoes"]) {
    await page.goto(`/admin/gestao?area=crescimento&tab=${tab}`);
    await expect(
      page.locator(".growth-hub .growth-section-head").first(),
    ).toBeVisible();
    await expect(page.locator(".growth-hub .loading")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const axe = await new AxeBuilder({ page })
      .include(".growth-hub")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(axe.violations).toEqual([]);
    await page.screenshot({
      path: `docs/screenshots/crescimento/${tab}-mobile.png`,
      fullPage: true,
    });
  }
});

test("profissional, pacote, recebimento e ficha do corte persistem pelo painel", async ({
  page,
}) => {
  const name = `Talento ${Date.now()}`;
  await page.goto("/admin/gestao?area=crescimento&tab=equipe");
  await page.getByRole("button", { name: "Adicionar profissional" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome", { exact: true }).fill(name);
  await dialog.getByLabel("Especialidade (opcional)").fill("Degradê e barba");
  await dialog.getByLabel("Comissão sobre o recebido (%)").fill("30");
  await dialog.getByRole("button", { name: "Salvar profissional" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await page.goto("/admin/gestao?area=crescimento&tab=pacotes");
  await page.getByRole("button", { name: "Criar pacote" }).click();
  await dialog.getByLabel("Nome do pacote").fill(`Corte em dia ${Date.now()}`);
  await dialog.getByLabel("Preço total (R$)").fill("120");
  await dialog.getByRole("button", { name: "Salvar pacote" }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: "Registrar venda" }).first().click();
  await dialog
    .getByRole("combobox", { name: "Cliente", exact: true })
    .selectOption({ index: 1 });
  await dialog
    .getByRole("button", { name: "Confirmar recebimento e liberar créditos" })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("créditos restantes").first()).toBeVisible();
  await page.reload();
  await expect(page.getByText("créditos restantes").first()).toBeVisible();
  const r = await page.request.get("/api/snapshot"),
    data = await r.json();
  const customer = data.customers[0];
  await page.goto("/admin/clientes");
  await page
    .getByRole("textbox", { name: "Buscar cliente" })
    .fill(customer.name);
  await page.locator(".contact-row.customer-open").first().click();
  await page.getByText("Ficha do corte", { exact: false }).click();
  await page.getByLabel("Máquina / pente").fill("0,5 nas laterais");
  await page.getByLabel("Acabamento", { exact: true }).fill("Natural");
  await page.getByRole("button", { name: "Salvar ficha" }).click();
  await expect(page.getByText("Ficha atualizada.")).toBeVisible();
  const pref = await page.request.get(
    `/api/growth/preferences?customer=${customer.id}`,
  );
  expect((await pref.json()).preferences.clipper).toBe("0,5 nas laterais");
  await page.goto(
    "/agendar?services=" +
      data.services.find((s: { active: boolean }) => s.active).id,
  );
  await expect(page.getByLabel("Com quem você quer agendar?")).toBeVisible();
  await page
    .getByLabel("Com quem você quer agendar?")
    .selectOption({ label: `${name} · Degradê e barba` });
  await expect(
    page.getByRole("heading", { name: "Escolha seu horário" }),
  ).toBeVisible();
});
