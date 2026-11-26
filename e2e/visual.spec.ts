import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("identidade urbana mantém contraste, ações acessíveis e navegação responsiva", async ({
  page,
  request,
}) => {
  expect((await (await request.get("/api/public")).json()).demo).toBe(true);
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(page.locator(".pocket-home")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [320, 375, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(
      page.getByRole("button", { name: "Agendar cliente", exact: true }),
    ).toBeInViewport();
    if (width >= 1200) {
      await expect(page.locator(".mobile-sheet-heading")).toBeHidden();
      await expect(page.locator(".mobile-sheet-account")).toBeHidden();
    }
    if (width <= 760) {
      const bottomNav = page.getByRole("navigation", {
        name: "Navegação inferior",
      });
      await expect(bottomNav.getByRole("link")).toHaveCount(4);
      await expect(bottomNav).toHaveCSS("position", "fixed");
      for (const link of await bottomNav.getByRole("link").all()) {
        const box = await link.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(48);
      }
      if (width === 390) {
        const pendencies = page.locator(".home-pendency");
        await expect(pendencies).toHaveCount(4);
        const expandPendencies = page.getByRole("button", {
          name: /Ver todas/,
        });
        await expect(expandPendencies).toBeVisible();
        await expandPendencies.click();
        expect(await pendencies.count()).toBeGreaterThan(4);
        await page.getByRole("button", { name: "Ver menos" }).click();
        await expect(pendencies).toHaveCount(4);
        const quickActions = page.getByRole("region", {
          name: "Ações rápidas",
        });
        await quickActions
          .getByRole("button", { name: "Agendar cliente" })
          .click();
        await expect(
          page.getByRole("dialog", { name: "Adicionar encaixe" }),
        ).toBeVisible();
        await page.getByRole("button", { name: "Fechar" }).click();
        await quickActions
          .getByRole("button", { name: "Bloquear horário" })
          .click();
        await expect(
          page.getByRole("dialog", { name: "Bloquear horário" }),
        ).toBeVisible();
        await page.getByRole("button", { name: "Fechar" }).click();
        await quickActions
          .getByRole("button", { name: /Registrar pagamento/ })
          .click();
        const paymentPicker = page.getByRole("region", {
          name: "Escolha o atendimento para registrar pagamento",
        });
        await expect(paymentPicker).toBeVisible();
        await paymentPicker.getByRole("button").first().click();
        await expect(
          page.getByRole("dialog", { name: "Receber pagamento" }),
        ).toBeVisible();
        await page.getByRole("button", { name: "Fechar" }).click();
        await page.evaluate(() =>
          window.scrollTo(0, document.body.scrollHeight),
        );
        await expect(bottomNav).toBeInViewport();
        for (const [href, label] of [
          ["/admin", "Início"],
          ["/admin/agenda", "Agenda"],
          ["/admin/clientes", "Clientes"],
          ["/admin/gestao", "Gestão"],
        ]) {
          await bottomNav
            .getByRole("link", { name: label, exact: true })
            .click();
          await expect(page).toHaveURL(
            new RegExp(href.replaceAll("/", "\\/") + "$"),
          );
          await expect(
            bottomNav.getByRole("link", { name: label, exact: true }),
          ).toHaveAttribute("aria-current", "page");
        }
        await page.goto("/admin");
      }
      await page.getByRole("button", { name: "Abrir menu" }).click();
      const drawer = page.getByRole("dialog", { name: "Mais opções" });
      await expect(drawer).toBeVisible();
      await expect(
        drawer.getByRole("heading", { name: "Mais opções" }),
      ).toBeVisible();
      await expect(drawer).toHaveCSS("position", "fixed");
      const sheetBox = await drawer.boundingBox();
      expect(sheetBox!.height).toBeLessThan(360);
      expect(sheetBox!.y + sheetBox!.height).toBeGreaterThanOrEqual(840);
      await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
      await expect(drawer.locator(".primary-navigation")).toHaveCSS(
        "display",
        "none",
      );
      await expect(
        drawer.getByRole("link", { name: "Configurações" }),
      ).toBeVisible();
      await expect(
        drawer.getByRole("button", { name: "Compartilhar agenda" }),
      ).toBeVisible();
      await expect(drawer.locator(".mobile-sheet-account")).toBeVisible();
      await expect(
        drawer.getByRole("button", { name: "Sair da conta" }),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
      await expect(
        page.getByRole("button", { name: "Abrir menu" }),
      ).toBeFocused();
      if (width === 390) {
        await page.getByRole("button", { name: "Abrir menu" }).click();
        await drawer.locator(".mobile-sheet-close").click();
        await expect(drawer).toBeHidden();
        await page.getByRole("button", { name: "Abrir menu" }).click();
        await page
          .locator(".sidebar-scrim")
          .click({ position: { x: 12, y: 100 } });
        await expect(drawer).toBeHidden();
      }
    } else {
      const nav = page.getByRole("navigation", {
        name: "Navegação principal",
      });
      await expect(nav.getByRole("link")).toHaveCount(4);
    }
    if (width === 1440) {
      const sidebar = page.locator("#admin-sidebar");
      await page.getByRole("button", { name: "Recolher menu" }).click();
      await expect(page.locator(".app-shell")).toHaveClass(/sidebar-collapsed/);
      await expect(sidebar.locator('a[href="/admin/agenda"]')).toHaveAttribute(
        "title",
        "Agenda",
      );
      await page.getByRole("button", { name: "Expandir menu" }).click();
      await expect(page.locator(".app-shell")).not.toHaveClass(
        /sidebar-collapsed/,
      );
    }
    if (width === 390 || width === 1440) {
      const scan = await new AxeBuilder({ page }).analyze();
      expect(
        scan.violations.map((v) => ({
          id: v.id,
          targets: v.nodes.map((n) => n.target),
        })),
      ).toEqual([]);
    }
  }
  for (const area of [
    "agenda",
    "clientes",
    "gestao",
    "gestao?area=caixa",
    "gestao?area=despesas",
    "gestao?area=relatorios",
    "gestao?area=servicos",
    "gestao?area=fidelidade",
    "gestao?area=galeria",
    "gestao?area=configuracoes",
  ]) {
    await page.goto("/admin/" + area);
    await expect(page.locator(".focused-content h1")).toBeVisible();
    const scan = await new AxeBuilder({ page }).analyze();
    expect(
      scan.violations.map((v) => ({
        id: v.id,
        targets: v.nodes.map((n) => n.target),
      })),
      area,
    ).toEqual([]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("link", { name: "Configurações" }).click();
  await expect(page).toHaveURL(/\/admin\/gestao\?area=configuracoes$/);
  await page.goto("/admin");
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Compartilhar agenda" }).click();
  await expect(
    page.getByRole("dialog", { name: "Compartilhar agenda" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Sair da conta" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
});

test("atendimento em andamento destaca cadeira e abre pagamento sem recarregar", async ({
  page,
  request,
}) => {
  expect((await (await request.get("/api/public")).json()).demo).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(page.locator(".pocket-home")).toBeVisible();
  const snap = await (await page.request.get("/api/snapshot")).json();
  const target = snap.appointments.find(
    (a: any) => a.status === "confirmed" && a.attendance === "not_started",
  );
  expect(target).toBeTruthy();
  await page.clock.install({
    time: new Date(new Date(target.start_at).getTime() - 5 * 60000),
  });
  const start = await page.request.post("/api/action", {
    headers: {
      Origin: process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3110",
    },
    data: { action: "appointment.start", payload: { id: target.id } },
  });
  expect(start.ok()).toBe(true);
  await page.reload();
  const timeline = page.locator(".home-timeline");
  await expect(timeline).toBeVisible();
  const currentAppointment = timeline.locator(
    ".home-timeline-entry.in-progress",
  );
  await expect(currentAppointment).toContainText(target.customer_name);
  await expect(currentAppointment).toContainText("Em atendimento");
  await expect(currentAppointment).toHaveClass(/is-next/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.screenshot({
    path: "docs/screenshots/visual-live-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: "docs/screenshots/visual-live-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const marker = await page.evaluate(() => {
    const value = crypto.randomUUID();
    (window as any).__visualMarker = value;
    return value;
  });
  await page
    .getByRole("button", { name: "Finalizar atendimento", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Atendimento finalizado" }),
  ).toBeVisible();
  expect(await page.evaluate(() => (window as any).__visualMarker)).toBe(
    marker,
  );
  const scan = await new AxeBuilder({ page }).analyze();
  expect(
    scan.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.screenshot({
    path: "docs/screenshots/visual-payment-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Ainda não pagou", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const after = await (await page.request.get("/api/snapshot")).json();
  expect(after.appointments.find((a: any) => a.id === target.id).status).toBe(
    "completed",
  );
});
