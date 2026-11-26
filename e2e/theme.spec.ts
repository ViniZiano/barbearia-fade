import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { addDay, dayKey } from "../src/lib/time";

test("aparência persiste, usa tokens e mantém contraste nas rotas em desktop e mobile", async ({
  page,
}) => {
  test.setTimeout(240000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(page.locator(".product-home")).toBeVisible({ timeout: 30000 });
  const findings: unknown[] = [];
  for (const theme of ["dark", "light"]) {
    await page.goto("/admin/gestao?area=configuracoes");
    await page
      .getByRole("button", {
        name: theme === "dark" ? "Escuro" : "Claro",
        exact: true,
      })
      .click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      for (const [name, route, ready] of [
        ["inicio", "/admin", ".product-home"],
        ["agenda", "/admin/agenda", ".pocket-agenda"],
        ["clientes", "/admin/clientes", ".contact-list, .empty"],
        [
          "gestao",
          "/admin/gestao",
          ".product-finance, .pocket-finance, .movement-list",
        ],
        [
          "configuracoes",
          "/admin/gestao?area=configuracoes",
          ".theme-settings",
        ],
        ["notificacoes", "/admin/notificacoes", '[role="dialog"]'],
        ["agendamento", "/agendar", "button[aria-pressed]"],
        ["conta", "/cliente", 'input[type="password"]'],
      ]) {
        await page.goto(route);
        await expect(page.locator(ready).first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        expect(
          await page.evaluate(() =>
            getComputedStyle(document.documentElement)
              .getPropertyValue("--primary")
              .trim(),
          ),
        ).toBe("#2563eb");
        expect(
          await page.evaluate(() =>
            getComputedStyle(document.documentElement)
              .getPropertyValue("--background")
              .trim(),
          ),
        ).toBe(theme === "dark" ? "#0b0d10" : "#f5f6f8");
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        );
        if (overflow)
          findings.push({ theme, width, name, issue: "horizontal overflow" });
        const result = await new AxeBuilder({ page }).analyze();
        for (const v of result.violations)
          findings.push({
            theme,
            width,
            name,
            id: v.id,
            nodes: v.nodes.map((n) => ({
              target: n.target,
              summary: n.failureSummary,
            })),
          });
        await page.screenshot({
          path: `docs/screenshots/black-white-blue/${name}-${theme}-${width}.png`,
          fullPage: true,
        });
      }
    }
  }
  // Login is inspected after ending the administrative session.
  await page.context().clearCookies();
  for (const theme of ["dark", "light"])
    for (const width of [1440, 390]) {
      await page.evaluate((t) => localStorage.setItem("ph-theme", t), theme);
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/admin/login");
      await expect(
        page.getByRole("button", { name: "Explorar demonstração" }),
      ).toBeVisible();
      const result = await new AxeBuilder({ page }).analyze();
      for (const v of result.violations)
        findings.push({
          theme,
          width,
          name: "login",
          id: v.id,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        });
      await page.screenshot({
        path: `docs/screenshots/black-white-blue/login-${theme}-${width}.png`,
        fullPage: true,
      });
    }
  expect(findings).toEqual([]);
});

test("seleções, calendário, contato e revisão do agendamento mantêm contraste nos dois temas", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/agendar");
  const info = await (await page.request.get("/api/public")).json();
  const service = info.services.find(
    (s: { name: string }) => s.name === "Corte masculino",
  );
  let date = "";
  for (let offset = 8; offset < 15; offset++) {
    const candidate = addDay(
      dayKey(new Date(), info.settings.timezone),
      offset,
    );
    const result = await (
      await page.request.get(
        `/api/slots?date=${candidate}&services=${service.id}`,
      )
    ).json();
    if (result.slots.length) {
      date = candidate;
      break;
    }
  }
  expect(date).not.toBe("");
  const findings: unknown[] = [];
  for (const theme of ["dark", "light"])
    for (const width of [1440, 390]) {
      await page.evaluate((t) => localStorage.setItem("ph-theme", t), theme);
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await page.goto("/agendar");
      const capture = async (step: string) => {
        const result = await new AxeBuilder({ page }).analyze();
        findings.push(
          ...result.violations.map((v) => ({
            theme,
            width,
            step,
            id: v.id,
            nodes: v.nodes.map((n) => ({
              target: n.target,
              summary: n.failureSummary,
            })),
          })),
        );
        await page.screenshot({
          path: `docs/screenshots/black-white-blue/agendamento-${step}-${theme}-${width}.png`,
          fullPage: true,
        });
      };
      await page.getByRole("button", { name: /Corte masculino/ }).click();
      await expect(
        page.getByRole("button", { name: /Corte masculino/ }),
      ).toHaveAttribute("aria-pressed", "true");
      await capture("selecionado");
      await page
        .getByRole("button", { name: "Escolher horário", exact: true })
        .click();
      await page.getByRole("button", { name: "Escolher outra data" }).click();
      await page
        .getByRole("textbox", { name: "Data do atendimento" })
        .fill(date);
      await page.locator(".public-slots .slot").first().click();
      await capture("horarios");
      await page
        .getByRole("button", { name: "Continuar", exact: true })
        .click();
      await page
        .getByLabel("Nome completo", { exact: true })
        .fill("Cliente Visual");
      await page
        .getByLabel("WhatsApp com DDD", { exact: true })
        .fill("81999994444");
      await capture("contato");
      await page
        .getByRole("button", { name: "Revisar agendamento", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Confira seu agendamento" }),
      ).toBeVisible();
      await capture("revisao");
    }
  await page.emulateMedia({ media: "print", reducedMotion: "reduce" });
  expect(
    await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
  ).toBe("rgb(255, 255, 255)");
  expect(findings).toEqual([]);
});
