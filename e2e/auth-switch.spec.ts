import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const active = (page: import("@playwright/test").Page) =>
  page.locator('[data-auth-form][data-active="true"]');
const stage = (page: import("@playwright/test").Page) =>
  page.locator("[data-auth-mode]");
async function settled(page: import("@playwright/test").Page, mode: string) {
  await expect(stage(page)).toHaveAttribute("data-auth-mode", mode);
  await expect(stage(page)).toHaveAttribute("data-transitioning", "false");
}
test("desktop slides both ways, isolates inactive forms and restores focus without a page reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/cliente");
  await settled(page, "login");
  await page.evaluate(() => document.fonts.ready);
  const originalHeight = await stage(page).evaluate(
    (e) => e.getBoundingClientRect().height,
  );
  await active(page)
    .getByLabel("E-mail", { exact: true })
    .fill("remember@example.invalid");
  const circleBefore = await page
    .locator("[data-auth-circle]")
    .evaluate((e) => getComputedStyle(e).transform);
  await page
    .getByRole("complementary")
    .getByRole("button", { name: "Criar conta", exact: true })
    .click();
  await expect(stage(page)).toHaveAttribute("data-transitioning", "true");
  expect(
    await page
      .locator("[data-auth-form]")
      .evaluateAll((es) => es.every((e) => (e as HTMLElement).inert)),
  ).toBe(true);
  await page.waitForTimeout(250);
  await page.screenshot({
    path: "docs/screenshots/auth/sliding-mid-transition.png",
    fullPage: true,
  });
  await settled(page, "signup");
  await expect(
    page.getByRole("heading", { name: "Crie sua conta" }),
  ).toBeFocused();
  expect(
    await page
      .locator("[data-auth-circle]")
      .evaluate((e) => getComputedStyle(e).transform),
  ).not.toBe(circleBefore);
  expect(
    await stage(page).evaluate((e) => e.getBoundingClientRect().height),
  ).toBeCloseTo(originalHeight, 0);
  await expect(
    page.getByRole("textbox", { name: "E-mail", exact: true }),
  ).toHaveCount(1);
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
  await page.screenshot({
    path: "docs/screenshots/auth/sliding-signup-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("complementary")
    .getByRole("button", { name: "Entrar", exact: true })
    .click();
  await settled(page, "login");
  await expect(
    page.getByRole("heading", { name: "Boas-vindas." }),
  ).toBeFocused();
  await expect(active(page).getByLabel("E-mail", { exact: true })).toHaveValue(
    "remember@example.invalid",
  );
  expect(
    await page.evaluate(
      () => performance.getEntriesByType("navigation").length,
    ),
  ).toBe(1);
  await page.screenshot({
    path: "docs/screenshots/auth/sliding-login-desktop.png",
    fullPage: true,
  });
});

test("rapid repeated switching stays stable and browser history restores the matching form", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/admin/login");
  await settled(page, "login");
  const before = await page.evaluate(() => history.length);
  await page
    .getByRole("complementary")
    .getByRole("button", { name: "Criar conta", exact: true })
    .evaluate((b) => {
      for (let n = 0; n < 8; n++) (b as HTMLButtonElement).click();
    });
  await settled(page, "signup");
  expect(await page.evaluate(() => history.length)).toBe(before + 1);
  await page.goBack();
  await settled(page, "login");
  await expect(
    page.getByRole("button", { name: "Acessar meu painel" }),
  ).toBeVisible();
  await page.goForward();
  await settled(page, "signup");
  for (let n = 0; n < 4; n++) {
    await page
      .getByRole("complementary")
      .getByRole("button", {
        name: n % 2 === 0 ? "Entrar" : "Criar conta",
        exact: true,
      })
      .click();
    await settled(page, n % 2 === 0 ? "login" : "signup");
    expect(
      await page
        .locator("[data-auth-form]")
        .evaluateAll(
          (es) => es.filter((e) => !(e as HTMLElement).inert).length,
        ),
    ).toBe(1);
  }
});

test("mobile transitions keep fields usable at narrow widths and with a reduced keyboard viewport", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [390, 500],
    [768, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/cliente");
    await settled(page, "login");
    const box = await stage(page).boundingBox();
    expect(
      await page
        .locator("[data-auth-circle]")
        .evaluate((e) => getComputedStyle(e).display),
    ).toBe("none");
    await page
      .getByRole("button", { name: "Criar conta", exact: true })
      .click();
    await settled(page, "signup");
    await expect(
      page.getByRole("heading", { name: "Crie sua conta" }),
    ).toBeFocused();
    await active(page)
      .getByLabel("Nome", { exact: true })
      .fill("Cliente Mobile");
    await active(page)
      .getByLabel("E-mail", { exact: true })
      .fill("mobile@example.invalid");
    await active(page)
      .getByLabel("Senha", { exact: true })
      .fill("Minha senha para agendar 2026");
    await page
      .getByRole("button", { name: "Mostrar senha", exact: true })
      .click();
    await expect(
      active(page).getByLabel("Senha", { exact: true }),
    ).toHaveAttribute("type", "text");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect((await stage(page).boundingBox())!.height).toBeCloseTo(
      box!.height,
      0,
    );
    await page
      .getByRole("button", { name: "Entrar", exact: true })
      .scrollIntoViewIfNeeded();
    const button = await page
      .getByRole("button", { name: "Entrar", exact: true })
      .boundingBox();
    expect(button!.y + button!.height).toBeLessThanOrEqual(height + 1);
    const scan = await new AxeBuilder({ page }).analyze();
    expect(scan.violations).toEqual([]);
    await page.screenshot({
      path: `docs/screenshots/auth/sliding-signup-${width}-${height}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await settled(page, "login");
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() =>
        document.activeElement
          ?.closest("[data-auth-form]")
          ?.getAttribute("data-auth-form"),
      ),
    ).toBe("login");
  }
});

test("reduced motion switches immediately and direct signup entry can return to client login", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/cliente/cadastro");
  await settled(page, "signup");
  await page.setViewportSize({ width: 1440, height: 1000 });
  expect(
    await page
      .locator("[data-auth-circle]")
      .evaluate((e) => getComputedStyle(e).transitionDuration),
  ).toBe("0s");
  await page
    .getByRole("complementary")
    .getByRole("button", { name: "Entrar", exact: true })
    .click();
  await settled(page, "login");
  await expect(
    page.getByRole("heading", { name: "Boas-vindas." }),
  ).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Entrar na Minha Conta", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Esqueceu sua senha?" }).click();
  await expect(page).toHaveURL(/\/cliente\/recuperar-email$/);
});

test("pending login blocks switching and a server error preserves entered credentials", async ({
  page,
}) => {
  let release: (() => Promise<void>) | undefined;
  await page.route("**/api/client/login", async (route) => {
    await new Promise<void>((resolve) => {
      release = async () => {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({
            error: "Confira seus dados e tente novamente.",
          }),
        });
        resolve();
      };
    });
  });
  await page.goto("/cliente");
  await settled(page, "login");
  await active(page)
    .getByLabel("E-mail", { exact: true })
    .fill("pending@example.invalid");
  await active(page)
    .getByLabel("Senha", { exact: true })
    .fill("Senha para conferir 2026");
  await page
    .getByRole("button", { name: "Entrar na Minha Conta", exact: true })
    .click();
  await expect(active(page).locator("form")).toHaveAttribute(
    "aria-busy",
    "true",
  );
  await page
    .getByRole("complementary")
    .getByRole("button", { name: "Criar conta", exact: true })
    .click();
  await settled(page, "login");
  await expect.poll(() => !!release).toBe(true);
  await release!();
  await expect(active(page).getByRole("alert")).toContainText(
    "Confira seus dados",
  );
  await expect(active(page).getByLabel("E-mail", { exact: true })).toHaveValue(
    "pending@example.invalid",
  );
});
