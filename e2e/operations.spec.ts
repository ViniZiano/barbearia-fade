import { expect, test } from "@playwright/test";
import sharp from "sharp";
test.beforeEach(async ({ request, page }) => {
  expect((await (await request.get("/api/public")).json()).demo).toBe(true);
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(
    page.getByRole("heading", { name: "Visão geral", exact: true }),
  ).toBeVisible();
});
test("acervo valida upload, mantém imagem privada e remove acesso", async ({
  page,
  request,
}) => {
  await page.goto("/admin/galeria");
  await page.getByLabel("Título / descrição").fill("Imagem fictícia de teste");
  const bytes = await sharp({
    create: { width: 32, height: 32, channels: 3, background: "#a28666" },
  })
    .png()
    .toBuffer();
  await page
    .getByLabel("Imagem (JPEG, PNG ou WebP, até 5 MB)")
    .setInputFiles({ name: "teste.png", mimeType: "image/png", buffer: bytes });
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Adicionar ao acervo" }).click();
  const img = page.getByRole("img", { name: "Imagem fictícia de teste" });
  await expect(img).toBeVisible();
  const src = await img.getAttribute("src");
  expect((await request.get(src!)).status()).toBe(401);
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Remover Imagem fictícia de teste" })
    .click();
  await expect(img).not.toBeVisible();
});
test("agenda e financeiro funcionam em 320, 375 e 768 pixels", async ({
  page,
}) => {
  for (const width of [320, 375, 768]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["agenda", "financeiro", "configuracoes"]) {
      await page.goto("/admin/" + path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        `overflow em ${path} ${width}px`,
      ).toBe(true);
    }
  }
});
