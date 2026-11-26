import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { dayKey, addDay } from "../src/lib/time";
import { metrics } from "../src/lib/metrics";
import { money } from "../src/lib/types";
const origin = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3110";
async function state(page: Page) {
  return (await page.request.get("/api/snapshot")).json();
}
async function command(page: Page, action: string, payload: unknown) {
  const r = await page.request.post("/api/action", {
    headers: { Origin: origin },
    data: { action, payload },
  });
  expect(r.ok(), await r.text()).toBe(true);
}
test.beforeEach(async ({ page, request }) => {
  expect((await (await request.get("/api/public")).json()).demo).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(page.locator(".pocket-home")).toBeVisible();
});

test("privacidade começa oculta e permanece por usuário, período, navegação e recarga", async ({
  page,
}) => {
  const data = await state(page);
  await expect(page.locator(".home-balance strong")).toHaveText("R$ ••••••");
  await expect(page.locator(".pocket-home")).not.toContainText(/R\$\s*\d/);
  await page
    .getByRole("button", { name: "Mostrar valores", exact: true })
    .click();
  await expect(page.locator(".home-balance strong")).toHaveText(
    money(metrics(data, data.today, data.today).net),
  );
  const me = await (await page.request.get("/api/me")).json();
  expect(
    await page.evaluate(
      (id) => localStorage.getItem(`ph:financial-privacy:${id}`),
      me.user.id,
    ),
  ).toBe("visible");
  await page
    .getByRole("navigation", { name: "Navegação inferior" })
    .getByRole("link", { name: "Gestão" })
    .click();
  await expect(page.locator(".ledger-received strong")).toHaveText(
    money(metrics(data, data.today, data.today).net),
  );
  await page
    .getByRole("button", { name: "Ocultar valores", exact: true })
    .click();
  await expect(page.locator(".pocket-ledger")).not.toContainText(/R\$\s*\d/);
  expect(
    await page
      .locator(".focused-content [title],.focused-content [aria-label]")
      .evaluateAll((nodes) =>
        nodes
          .map((n) => n.getAttribute("title") || n.getAttribute("aria-label"))
          .join(" "),
      ),
  ).not.toMatch(/R\$\s*\d/);
  await page.reload();
  await expect(page.locator(".ledger-received strong")).toHaveText("R$ ••••••");
  await page.evaluate(() =>
    localStorage.setItem("ph:financial-privacy:outro-usuario", "visible"),
  );
  await page.goto("/admin");
  await expect(page.locator(".home-balance strong")).toHaveText("R$ ••••••");
});

test("movimentações combinam entradas, despesas e estornos com totais corretos e detalhes", async ({
  page,
}) => {
  await page.goto("/admin/gestao");
  const data = await state(page),
    m = metrics(data, data.today, data.today);
  await page
    .getByRole("button", { name: "Mostrar valores", exact: true })
    .click();
  await expect(
    page.locator(".ledger-summary > div").nth(0).locator("strong"),
  ).toHaveText(money(m.net));
  await expect(
    page.locator(".ledger-summary > div").nth(1).locator("strong"),
  ).toHaveText(money(m.expenses));
  await expect(
    page.locator(".ledger-summary > div").nth(2).locator("strong"),
  ).toHaveText(money(m.result));
  await expect(
    page.locator(".pocket-ledger").getByRole("button", {
      name: /Hoje|Este mês|Outro período/,
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    page
      .locator(".movement-list")
      .getByRole("button", { name: /Estornar|Registrar devolução/ }),
  ).toHaveCount(0);
  await page.goto("/admin/gestao?area=relatorios");
  await page.getByText("Histórico de movimentações", { exact: true }).click();
  await expect(page.locator(".movement-row")).toHaveCount(10);
  await page.getByRole("button", { name: /Mostrar mais/ }).click();
  expect(await page.locator(".movement-row").count()).toBeGreaterThan(10);
  await page.locator(".movement-row.expense").first().click();
  await expect(page.getByRole("dialog")).toContainText("Despesa");
  await expect(page.locator(".compact-facts")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/admin/gestao");
  await expect(page.locator(".ledger-received strong")).toHaveText(
    money(metrics(data, data.today, data.today).net),
  );
});

test("estorno exige detalhes, motivo e confirmação; persiste auditoria e respeita autorização", async ({
  page,
  request,
}) => {
  const before = await state(page);
  await page.goto("/admin/gestao");
  await page.locator(".movement-row.payment").first().click();
  await page
    .getByRole("dialog")
    .getByText("Outras ações", { exact: true })
    .click();
  await page
    .getByRole("button", { name: "Registrar devolução", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Confirmar registro da devolução" }),
  ).toHaveCount(0);
  await page.getByLabel("Valor a devolver (R$)").fill("1,00");
  await page
    .getByLabel("Motivo da devolução")
    .fill("Devolução de teste de interface");
  await page.getByRole("button", { name: "Revisar devolução" }).click();
  expect((await state(page)).refunds.length).toBe(before.refunds.length);
  await expect(page.locator(".refund-review")).toContainText(
    "Este registro apenas ajusta o financeiro interno",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Mostrar valores", exact: true })
    .click();
  await expect(page.locator(".refund-review strong")).toHaveText(money(100));
  const scan = await new AxeBuilder({ page }).analyze();
  expect(
    scan.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page
    .getByRole("button", { name: "Confirmar registro da devolução" })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  const after = await state(page),
    refund = after.refunds.find(
      (r: any) => !before.refunds.some((b: any) => b.id === r.id),
    );
  expect(refund.amount).toBe(100);
  expect(refund.reason).toBe("Devolução de teste de interface");
  expect(after.audit.some((a: any) => a.action === "payment.refunded")).toBe(
    true,
  );
  await expect(page.locator(".movement-row.refund").first()).toContainText(
    "Devolução registrada",
  );
  expect(
    (
      await request.post("/api/action", {
        headers: { Origin: origin },
        data: {
          action: "refund",
          payload: {
            id: refund.payment_id,
            amount: 1,
            reason: "Não autorizado",
            key: crypto.randomUUID(),
          },
        },
      })
    ).status(),
  ).toBe(401);
  const invalid = await page.request.post("/api/action", {
    headers: { Origin: origin },
    data: {
      action: "refund",
      payload: {
        id: refund.payment_id,
        amount: 99999999,
        reason: "Acima do disponível",
        key: crypto.randomUUID(),
      },
    },
  });
  expect(invalid.ok()).toBe(false);
  expect((await state(page)).refunds.length).toBe(after.refunds.length);
});

test("encaixe é secundário, clientes omitem telefones na lista e modos da agenda permanecem", async ({
  page,
}) => {
  await expect(
    page
      .locator(".pocket-home")
      .getByRole("button", { name: /Agendar|Encaixe|Bloquear/i }),
  ).toHaveCount(0);
  await page.goto("/admin/agenda");
  const agendaData = await state(page);
  await page
    .getByRole("textbox", { name: "Data da agenda" })
    .fill(
      dayKey(agendaData.appointments[0].start_at, agendaData.settings.timezone),
    );
  await expect(page.locator(".compact-booking").first()).toBeVisible();
  await expect(page.locator(".timeline")).toHaveCount(0);
  await page.getByRole("button", { name: "Mês", exact: true }).click();
  await expect(page.locator(".pocket-month")).toBeVisible();
  const scan = await new AxeBuilder({ page }).analyze();
  expect(
    scan.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.getByRole("button", { name: "Semana", exact: true }).click();
  await expect(page.locator(".pocket-week .compact-day")).toHaveCount(7);
  await page.getByRole("button", { name: "Dia", exact: true }).click();
  await page.goto("/admin/clientes");
  const data = await state(page),
    client = data.customers[0];
  await expect(
    page.locator(".contact-list").getByRole("button", { name: /Agendar/ }),
  ).toHaveCount(0);
  await expect(page.locator(".contact-list")).not.toContainText(client.phone);
  await page
    .getByRole("textbox", { name: "Buscar cliente" })
    .fill(client.phone);
  await page.locator(".contact-row").filter({ hasText: client.name }).click();
  await expect(page.getByRole("dialog")).toContainText(client.phone);
  await expect(page.locator(".client-facts")).toContainText(
    "último atendimento",
  );
});

test("cartão e pagamento parcial usam as opções compactas e persistem saldo", async ({
  page,
}) => {
  const data = await state(page),
    service = data.services.find((s: any) => s.active);
  let date = addDay(data.today, 24);
  while (new Date(date + "T12:00:00Z").getUTCDay() === 0)
    date = addDay(date, 1);
  const slots = (
    await (
      await page.request.get(`/api/slots?date=${date}&services=${service.id}`)
    ).json()
  ).slots;
  const response = await page.request.post("/api/book", {
    headers: { Origin: origin },
    data: {
      name: "Teste pagamento compacto",
      phone: "11900007771",
      email: "",
      serviceIds: [service.id],
      start: slots[0],
      key: crypto.randomUUID(),
      source: "manual",
    },
  });
  expect(response.ok()).toBe(true);
  const created = await response.json();
  await command(page, "appointment.confirm", { id: created.id });
  await command(page, "appointment.start", { id: created.id });
  await page.goto("/admin/agenda");
  await page.getByRole("textbox", { name: "Data da agenda" }).fill(date);
  await page.getByRole("button", { name: /Teste pagamento compacto/ }).click();
  await page
    .locator(".context-panel")
    .getByRole("button", { name: "Finalizar atendimento", exact: true })
    .click();
  await page.getByRole("button", { name: "Cartão", exact: true }).click();
  await page.getByRole("button", { name: "Débito", exact: true }).click();
  await page.getByText("Pagamento parcial", { exact: false }).click();
  await page.getByLabel("Valor recebido (R$)").fill("1,00");
  await page.getByRole("button", { name: "Confirmar recebimento" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  const after = await state(page),
    a = after.appointments.find((a: any) => a.id === created.id),
    p = after.payments.find((p: any) => p.appointment_id === created.id);
  expect(a.status).toBe("completed");
  expect(a.paid).toBe(100);
  expect(p.method).toBe("debit");
  expect(a.total - a.discount - a.paid).toBeGreaterThan(0);
});
