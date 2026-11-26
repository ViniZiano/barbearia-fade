import { expect, test } from "@playwright/test";
test("login não exige regras de criação de senha e permite visualizar o valor", async ({
  page,
}) => {
  await page.goto("/admin/login");
  const input = page
    .locator('[data-auth-form][data-active="true"]')
    .getByLabel("Senha", { exact: true });
  await expect(page.getByRole("meter")).toHaveCount(0);
  await expect(page.locator(".password-requirements li")).toHaveCount(0);
  await input.fill("ÁBC1");
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(input).toHaveAttribute("type", "text");
  await expect(input).toHaveValue("ÁBC1");
  await page.getByRole("button", { name: "Ocultar senha" }).click();
  await expect(input).toHaveAttribute("type", "password");
});
test("indicador não altera nem bloqueia a senha no envio", async ({ page }) => {
  let submitted: unknown;
  await page.route("**/api/login", async (route) => {
    submitted = route.request().postDataJSON();
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: "E-mail ou senha incorretos." }),
    });
  });
  await page.goto("/admin/login");
  await page
    .locator('[data-auth-form][data-active="true"]')
    .getByLabel("E-mail", { exact: true })
    .fill("teste@example.invalid");
  await page
    .locator('[data-auth-form][data-active="true"]')
    .getByLabel("Senha", { exact: true })
    .fill("Ab!");
  await page.getByRole("button", { name: "Acessar meu painel" }).click();
  await expect(
    page.locator('[data-auth-form][data-active="true"] .error'),
  ).toHaveText("E-mail ou senha incorretos.");
  expect(submitted).toEqual({
    email: "teste@example.invalid",
    password: "Ab!",
  });
});
