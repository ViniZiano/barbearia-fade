import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { addDay, dayKey } from "../src/lib/time";
const origin = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3110";
async function data(page: Page) {
  return (await page.request.get("/api/public")).json();
}
async function availableDate(page: Page, ids: string[], offset = 12) {
  const info = await data(page);
  for (let n = offset; n < offset + 7; n++) {
    const date = addDay(dayKey(new Date(), info.settings.timezone), n);
    const result = await (
      await page.request.get(
        `/api/slots?date=${date}&services=${ids.join(",")}`,
      )
    ).json();
    if (result.slots.length) return { date, slots: result.slots as string[] };
  }
  throw Error("Sem horários na base isolada");
}
async function start(page: Page, offset = 12) {
  await page.goto("/agendar");
  await page.getByRole("button", { name: /Corte masculino/ }).click();
  const info = await data(page),
    service = info.services.find((s: any) => s.name === "Corte masculino");
  const target = await availableDate(page, [service.id], offset);
  await page
    .getByRole("button", { name: "Escolher horário", exact: true })
    .click();
  await page.getByRole("button", { name: "Escolher outra data" }).click();
  await page
    .getByRole("textbox", { name: "Data do atendimento" })
    .fill(target.date);
  await page.locator(".public-slots .slot").first().click();
  return target;
}
async function contact(
  page: Page,
  name = "Cliente teste público",
  phone = "81999992221",
) {
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByLabel("Nome completo", { exact: true }).fill(name);
  await page.getByLabel("WhatsApp com DDD", { exact: true }).fill(phone);
  await page
    .getByRole("button", { name: "Revisar agendamento", exact: true })
    .click();
}
async function scan(page: Page) {
  const r = await new AxeBuilder({ page }).analyze();
  expect(
    r.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
}
async function shot(page: Page, step: string) {
  for (const [device, width, height] of [
    ["desktop", 1440, 1000],
    ["mobile", 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({
      path: `docs/screenshots/cliente-after-${step}-${device}.png`,
      fullPage: true,
    });
  }
}
test.beforeEach(async ({ page }) => {
  expect((await data(page)).demo).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
});
test("serviços múltiplos, calendário real, validação, retorno, confirmação e capturas", async ({
  page,
}) => {
  const info = await data(page);
  await page.goto("/agendar");
  await page.getByRole("button", { name: /Corte masculino/ }).click();
  await page.getByRole("button", { name: /Barba completa/ }).click();
  const selected = info.services.filter((s: any) =>
    ["Corte masculino", "Barba completa"].includes(s.name),
  );
  const summary = page.locator('[class*="bottomSummary"]');
  await expect(summary).toContainText("60 min");
  await expect(summary).toContainText("80,00");
  await scan(page);
  await shot(page, "servicos");
  await page.setViewportSize({ width: 390, height: 844 });
  const target = await availableDate(
    page,
    selected.map((s: any) => s.id),
    19,
  );
  await page
    .getByRole("button", { name: "Escolher horário", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Semana anterior" })
    .isDisabled()
    .then((v) => expect(v).toBe(true));
  await page.getByRole("button", { name: "Próxima semana" }).click();
  await page.getByRole("button", { name: "Escolher outra data" }).click();
  await expect(
    page.getByRole("region", { name: "Calendário mensal" }),
  ).toBeVisible();
  await scan(page);
  await shot(page, "calendario");
  await page
    .getByRole("textbox", { name: "Data do atendimento" })
    .fill(target.date);
  await page.locator(".public-slots .slot").first().click();
  await scan(page);
  await shot(page, "horarios");
  await page.setViewportSize({ width: 390, height: 844 });
  const time = await page.locator(".slot[aria-pressed=true]").textContent();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  await page
    .getByRole("button", { name: "Revisar agendamento", exact: true })
    .click();
  await expect(page.getByLabel("Nome completo", { exact: true })).toBeFocused();
  await expect(
    page.getByLabel("Nome completo", { exact: true }),
  ).toHaveAttribute("aria-invalid", "true");
  await page
    .getByLabel("Nome completo", { exact: true })
    .fill("Cliente fluxo premium");
  await page
    .getByLabel("WhatsApp com DDD", { exact: true })
    .fill("20999991234");
  await page
    .getByRole("button", { name: "Revisar agendamento", exact: true })
    .click();
  await expect(
    page.getByLabel("WhatsApp com DDD", { exact: true }),
  ).toBeFocused();
  await expect(page.locator("#error-phone")).toContainText("DDD");
  await page
    .getByLabel("WhatsApp com DDD", { exact: true })
    .fill("+55 81 99999-2222");
  await expect(
    page.getByLabel("WhatsApp com DDD", { exact: true }),
  ).toHaveValue("(81) 99999-2222");
  await page.getByRole("heading", { name: "Quase pronto!" }).focus();
  await scan(page);
  await shot(page, "dados");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect(page.locator(".slot[aria-pressed=true]")).toHaveText(time!);
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(page.getByLabel("Nome completo", { exact: true })).toHaveValue(
    "Cliente fluxo premium",
  );
  await page
    .getByRole("button", { name: "Revisar agendamento", exact: true })
    .click();
  await scan(page);
  await shot(page, "revisao");
  await page.setViewportSize({ width: 390, height: 844 });
  let posts = 0;
  await page.route("**/api/book", async (r) => {
    posts++;
    await r.continue();
  });
  await page
    .getByRole("button", { name: "Confirmar horário", exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await expect(
    page.getByRole("heading", { name: "Reserva recebida!" }),
  ).toBeFocused();
  expect(posts).toBe(1);
  await scan(page);
  await shot(page, "sucesso");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Reserva recebida!" }),
  ).toBeVisible();
  const link = await page
    .getByRole("link", { name: "Ver minha reserva" })
    .getAttribute("href");
  const saved = await (
    await page.request.get("/api/reservation?token=" + link!.split("/").pop())
  ).json();
  expect(saved.appointment.status).toBe("pending");
  expect(saved.appointment.total).toBe(
    selected.reduce((n: number, s: any) => n + s.price, 0),
  );
});
test("duas pessoas no mesmo horário recebem resultado real e recuperação preserva contato", async ({
  page,
  browser,
}) => {
  const other = await browser.newContext({
      baseURL: origin,
      viewport: { width: 390, height: 844 },
    }),
    second = await other.newPage();
  try {
    await start(page, 25);
    await start(second, 25);
    await contact(page, "Cliente concorrência A", "81999992223");
    await contact(second, "Cliente concorrência B", "81999992224");
    await page
      .getByRole("button", { name: "Confirmar horário", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Reserva recebida!" }),
    ).toBeVisible();
    await second
      .getByRole("button", { name: "Confirmar horário", exact: true })
      .click();
    await expect(
      second.getByRole("heading", { name: "Escolha seu horário" }),
    ).toBeVisible();
    await expect(second.locator(".error[role=alert]")).toContainText(
      "indisponível",
    );
    await expect(
      second.getByRole("button", { name: "Continuar", exact: true }),
    ).toBeDisabled();
    await second.locator(".public-slots .slot").first().click();
    await second
      .getByRole("button", { name: "Continuar", exact: true })
      .click();
    await expect(
      second.getByLabel("Nome completo", { exact: true }),
    ).toHaveValue("Cliente concorrência B");
  } finally {
    await other.close();
  }
});
test("larguras móveis, teclado, resumo acessível e ausência de rolagem horizontal", async ({
  page,
}) => {
  await start(page, 34);
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  for (const width of [320, 375, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.getByLabel("Nome completo", { exact: true }).focus();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const button = page.getByRole("button", {
      name: "Revisar agendamento",
      exact: true,
    });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
    if (width < 900)
      expect(
        await page
          .locator('[class*="bottomSummary"]')
          .evaluate((el) => getComputedStyle(el).position),
      ).toBe("static");
    await scan(page);
  }
});
test("sucesso salvo no navegador precisa ser verificado pelo backend", async ({
  page,
}) => {
  await page.goto("/agendar");
  await page.evaluate(() =>
    sessionStorage.setItem(
      "ph-confirmation",
      JSON.stringify({ token: "invalid", status: "confirmed", id: "fake" }),
    ),
  );
  const r = page.waitForResponse((r) => r.url().includes("/api/reservation?"));
  await page.goto("/agendar/confirmacao");
  expect((await r).status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Escolha seu serviço" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Horário reservado!" }),
  ).toHaveCount(0);
});

test("confirmação automática usa estado persistido, exporta calendário e copia informações", async ({
  page,
}) => {
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(page.locator(".product-home")).toBeVisible();
  const snapshot = await (await page.request.get("/api/snapshot")).json();
  const settings = async (requireConfirmation: boolean) => {
    const response = await page.request.post("/api/action", {
      headers: { Origin: origin },
      data: {
        action: "settings",
        payload: { ...snapshot.settings, requireConfirmation },
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
  };
  try {
    await settings(false);
    await start(page, 42);
    await contact(page, "Cliente confirmação automática", "81999992226");
    await page
      .getByRole("button", { name: "Confirmar horário", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Horário reservado!" }),
    ).toBeVisible();
    const href = await page
      .getByRole("link", { name: "Ver minha reserva" })
      .getAttribute("href");
    const saved = await (
      await page.request.get("/api/reservation?token=" + href!.split("/").pop())
    ).json();
    expect(saved.appointment.status).toBe("confirmed");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Adicionar ao calendário" }).click();
    expect((await download).suggestedFilename()).toBe("fade-reserva.ics");
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    await page.getByRole("button", { name: "Copiar informações" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Informações copiadas",
    );
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      href!,
    );
    await scan(page);
  } finally {
    await settings(snapshot.settings.requireConfirmation);
  }
});
