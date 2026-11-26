import { test, expect, type APIRequestContext } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { authFixtures as f } from "./auth-fixtures";
const origin = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3110";
const post = (request: APIRequestContext, path: string, data: unknown) =>
  request.post("/api/" + path, { headers: { Origin: origin }, data });
test("login desktop e mobile tem identidade completa, foco, Google pendente e acessibilidade", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height] of [
    [1440, 1000],
    [390, 844],
    [320, 640],
    [390, 500],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/admin/login");
    await expect(
      page.getByRole("heading", { name: "Boas-vindas." }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continuar com Google" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("link", { name: "Esqueceu sua senha?" }),
    ).toBeVisible();
    await expect(page.getByRole("meter")).toHaveCount(0);
    await expect(
      page.getByText("Operating System", { exact: false }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "Acessar meu painel" }).click();
    await expect(
      page
        .locator('[data-auth-form][data-active="true"]')
        .getByLabel("E-mail", { exact: true }),
    ).toBeFocused();
    const scan = await new AxeBuilder({ page }).analyze();
    expect(
      scan.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      })),
    ).toEqual([]);
    await page.screenshot({
      path: `docs/screenshots/auth/login-${width}-${height}.png`,
      fullPage: true,
    });
  }
});
test("senha incorreta e e-mail inexistente têm erro genérico e Google indisponível não cria sessão", async ({
  page,
  request,
}) => {
  for (const email of [f.email, "ausente@example.invalid"]) {
    await page.goto("/admin/login");
    await page
      .locator('[data-auth-form][data-active="true"]')
      .getByLabel("E-mail", { exact: true })
      .fill(email);
    await page
      .locator('[data-auth-form][data-active="true"]')
      .getByLabel("Senha", { exact: true })
      .fill("senha incorreta");
    await page.getByRole("button", { name: "Acessar meu painel" }).click();
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "E-mail ou senha incorretos." }),
    ).toBeVisible();
  }
  const disabled = await post(page.request, "auth/google/start", {
    audience: "admin",
  });
  expect(disabled.status()).toBe(503);
  const callback = await page.request.get(
    "/api/auth/google/callback?code=inventado&state=inventado",
    { maxRedirects: 0 },
  );
  expect(callback.status()).toBe(303);
  expect(callback.headers().location).toContain(
    "/admin/login?auth_error=failed",
  );
  expect((await page.request.get("/api/snapshot")).status()).toBe(401);
});
test("senha administrativa real cria sessão HttpOnly, redireciona, renova e encerra no logout", async ({
  page,
  context,
  request,
}) => {
  test.skip(
    !!process.env.PLAYWRIGHT_BASE_URL,
    "Requer fixture isolada do servidor E2E.",
  );
  await page.goto("/admin/login");
  await page
    .locator('[data-auth-form][data-active="true"]')
    .getByLabel("E-mail", { exact: true })
    .fill(f.email);
  await page
    .locator('[data-auth-form][data-active="true"]')
    .getByLabel("Senha", { exact: true })
    .fill(f.password);
  await page.getByRole("button", { name: "Acessar meu painel" }).click();
  await expect(page.locator(".product-home")).toBeVisible();
  const session = (await context.cookies()).find(
    (c) => c.name === "ph_session",
  );
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).toBe("Lax");
  const renewed = await post(page.request, "auth/session/refresh", {});
  expect((await renewed.json()).renewed).toBe(true);
  await page
    .getByRole("button", { name: /Sair da conta/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect((await page.request.get("/api/snapshot")).status()).toBe(401);
});
test("staff, sessão expirada, conta cliente e origem externa não entram no painel", async ({
  page,
  context,
  request,
}) => {
  test.skip(
    !!process.env.PLAYWRIGHT_BASE_URL,
    "Requer fixture isolada do servidor E2E.",
  );
  expect(
    (
      await post(page.request, "login", {
        email: f.staffEmail,
        password: f.password,
      })
    ).status(),
  ).toBe(403);
  await context.addCookies([
    {
      name: "ph_session",
      value: f.expiredToken,
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await context.clearCookies();
  await context.addCookies([
    {
      name: "ph_client_session",
      value: f.googleClientToken,
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect((await page.request.get("/api/snapshot")).status()).toBe(401);
  expect(
    (
      await page.request.post("/api/auth/session/refresh", {
        headers: { Origin: "https://foreign.invalid" },
        data: {},
      })
    ).status(),
  ).toBe(403);
});
test("recuperação informa configuração pendente e link de uso único redefine senha sem autenticar automaticamente", async ({
  page,
  request,
}) => {
  test.skip(
    !!process.env.PLAYWRIGHT_BASE_URL,
    "Requer fixture isolada do servidor E2E.",
  );
  await page.goto("/admin/login");
  await page.getByRole("link", { name: "Esqueceu sua senha?" }).click();
  await expect(
    page.getByRole("heading", { name: "Recupere seu acesso." }),
  ).toBeVisible();
  await expect(
    page.getByText(/recuperação por e-mail ainda não está configurada/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Enviar instruções" }),
  ).toBeDisabled();
  await page.goto("/admin/redefinir?token=" + f.resetToken);
  await page
    .getByLabel("Nova senha", { exact: true })
    .fill("Nova senha E2E real 2026");
  await page
    .getByLabel("Confirme a nova senha")
    .fill("Nova senha E2E real 2026");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(
    page.getByRole("heading", { name: "Senha atualizada." }),
  ).toBeVisible();
  expect((await page.request.get("/api/snapshot")).status()).toBe(401);
  expect(
    (
      await post(page.request, "auth/password/reset", {
        audience: "admin",
        token: f.resetToken,
        password: f.password,
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await post(page.request, "login", {
        email: f.resetEmail,
        password: f.password,
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await post(page.request, "login", {
        email: f.resetEmail,
        password: "Nova senha E2E real 2026",
      })
    ).status(),
  ).toBe(200);
});
test("falha de conexão preserva o formulário e oferece erro sem confirmar login", async ({
  page,
}) => {
  await page.route("**/api/login", (route) => route.abort("failed"));
  await page.goto("/admin/login");
  await page
    .locator('[data-auth-form][data-active="true"]')
    .getByLabel("E-mail", { exact: true })
    .fill("conexao@example.invalid");
  await page
    .locator('[data-auth-form][data-active="true"]')
    .getByLabel("Senha", { exact: true })
    .fill("Minha senha para entrar");
  await page.getByRole("button", { name: "Acessar meu painel" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: /Sem conexão/ }),
  ).toBeVisible();
  await expect(
    page
      .locator('[data-auth-form][data-active="true"]')
      .getByLabel("E-mail", { exact: true }),
  ).toHaveValue("conexao@example.invalid");
  await expect(
    page.getByRole("button", { name: "Acessar meu painel" }),
  ).toBeEnabled();
});
test("cliente Google preparado como fixture completa WhatsApp e cadastra senha sem ganhar permissão administrativa", async ({
  page,
  context,
  request,
}) => {
  test.skip(
    !!process.env.PLAYWRIGHT_BASE_URL,
    "Fixture de domínio; não representa login real no provedor Google.",
  );
  await context.addCookies([
    {
      name: "ph_client_session",
      value: f.googleClientToken,
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/cliente");
  await expect(
    page.getByRole("heading", { name: "Só falta seu WhatsApp." }),
  ).toBeVisible();
  await page.getByLabel("WhatsApp com DDD").fill("81998765002");
  await page
    .getByRole("button", { name: "Continuar para Minha Conta" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Olá, Cliente." }),
  ).toBeVisible();
  expect((await page.request.get("/api/snapshot")).status()).toBe(401);
  await page.getByRole("button", { name: "Perfil", exact: true }).click();
  await page
    .getByLabel("Criar senha de acesso")
    .fill("Nova senha do cliente Google 2026");
  await page
    .getByRole("button", { name: "Cadastrar senha", exact: true })
    .click();
  await expect(
    page.getByLabel("Código de recuperação", { exact: true }),
  ).toHaveValue(/^PH-/);
  await page.getByRole("button", { name: "Já guardei meu código" }).click();
  await post(page.request, "client/logout", {});
  await page.goto("/cliente");
  await page
    .locator('[data-auth-form][data-active="true"]')
    .getByLabel("E-mail", { exact: true })
    .fill("google-client@example.invalid");
  await page
    .locator('[data-auth-form][data-active="true"]')
    .getByLabel("Senha", { exact: true })
    .fill("Nova senha do cliente Google 2026");
  await page
    .getByRole("button", { name: "Entrar na Minha Conta", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Olá, Cliente." }),
  ).toBeVisible();
  expect((await page.request.get("/api/snapshot")).status()).toBe(401);
});
