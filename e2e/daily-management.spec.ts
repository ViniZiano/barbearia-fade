import { test, expect, type Page } from "@playwright/test";
import {
  financialDay,
  financialMetrics,
  movements,
} from "../src/lib/financial-ledger";
import { addDay } from "../src/lib/time";
import { money } from "../src/lib/types";
const origin = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3110";
test.use({ timezoneId: "Asia/Tokyo" });
async function state(page: Page) {
  return (await page.request.get("/api/snapshot")).json();
}
async function action(page: Page, name: string, payload: unknown) {
  const r = await page.request.post("/api/action", {
    headers: { Origin: origin },
    data: { action: name, payload },
  });
  expect(r.ok(), await r.text()).toBe(true);
}
async function totals(page: Page, received: number, expense: number) {
  await expect(page.locator(".ledger-summary strong")).toHaveText([
    money(received),
    money(expense),
    money(received - expense),
  ]);
}
test.beforeEach(async ({ page, request }) => {
  expect((await (await request.get("/api/public")).json()).demo).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(page.locator(".pocket-home")).toBeVisible();
});

test("Gestão diária atualiza pagamento, despesa e estorno, mantendo histórico e privacidade", async ({
  page,
}) => {
  const before = await state(page),
    today = financialDay(),
    service = before.services.find((s: any) => s.active);
  let date = addDay(today, 26);
  while (new Date(date + "T12:00:00Z").getUTCDay() === 0)
    date = addDay(date, 1);
  const slots = (
    await (
      await page.request.get(`/api/slots?date=${date}&services=${service.id}`)
    ).json()
  ).slots;
  const bookingResponse = await page.request.post("/api/book", {
    headers: { Origin: origin },
    data: {
      name: "Recebimento da gestão diária",
      phone: "11900007772",
      email: "",
      serviceIds: [service.id],
      start: slots[0],
      key: crypto.randomUUID(),
      source: "manual",
    },
  });
  expect(bookingResponse.ok()).toBe(true);
  const booking = await bookingResponse.json();
  for (const name of ["confirm", "start", "complete"])
    await action(page, "appointment." + name, { id: booking.id });
  await action(page, "payment", {
    id: booking.id,
    amount: 100,
    method: "pix",
    key: crypto.randomUUID(),
  });
  await page.goto("/admin/gestao");
  await expect(page.locator(".ledger-period time")).toHaveAttribute(
    "datetime",
    today,
  );
  await expect(page.locator(".ledger-summary > div > span")).toHaveText([
    "Recebido hoje",
    "Despesas de hoje",
    "Saldo do dia",
  ]);
  await expect(
    page
      .locator(".pocket-ledger")
      .getByRole("button", { name: /^(Hoje|Este mês|Outro período)$/ }),
  ).toHaveCount(0);
  await expect(page.locator(".ledger-summary strong")).toHaveText([
    "R$ ••••••",
    "R$ ••••••",
    "R$ ••••••",
  ]);
  await page
    .getByRole("button", { name: "Mostrar valores", exact: true })
    .click();
  const baseline = await state(page),
    m = financialMetrics(baseline, today, today);
  await totals(page, m.net, m.expenses);
  await page.getByText("Outras ações", { exact: true }).click();
  await page
    .getByRole("button", { name: "Registrar despesa", exact: true })
    .click();
  await expect(page.getByLabel("Data da despesa")).toHaveValue(today);
  await page
    .getByLabel("Descrição", { exact: true })
    .fill("Material gestão diária");
  await page.getByLabel("Valor (R$)", { exact: true }).fill("2,00");
  await page
    .getByRole("button", { name: "Salvar registro", exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await totals(page, m.net, m.expenses + 200);
  await page
    .locator(".movement-row.payment")
    .filter({ hasText: "Recebimento da gestão diária" })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Ver atendimento", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Registrar pagamento", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar recebimento", exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  const paid = await state(page),
    a = paid.appointments.find((a: any) => a.id === booking.id),
    added = a.total - a.discount - 100;
  await totals(page, m.net + added, m.expenses + 200);
  await page.locator(".movement-row.payment").first().click();
  await page
    .getByRole("dialog")
    .getByText("Outras ações", { exact: true })
    .click();
  await page
    .getByRole("button", { name: "Registrar devolução", exact: true })
    .click();
  await page.getByLabel("Valor a devolver (R$)").fill("1,00");
  await page
    .getByLabel("Motivo da devolução")
    .fill("Ajuste validado no teste diário");
  await page.getByRole("button", { name: "Revisar devolução" }).click();
  await page
    .getByRole("button", { name: "Confirmar registro da devolução" })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await totals(page, m.net + added - 100, m.expenses + 200);
  const after = await state(page),
    todayRows = movements(after).filter((v) => v.day === today);
  await expect(page.locator(".movement-row").first()).toHaveAttribute(
    "data-movement-id",
    todayRows[0].id,
  );
  expect(
    await page
      .locator(".movement-row")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute("data-movement-id")),
      ),
  ).toEqual(todayRows.slice(0, 10).map((v) => v.id));
  expect(
    before.payments.every((p: any) =>
      after.payments.some((v: any) => v.id === p.id),
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Ocultar valores", exact: true })
    .click();
  await expect(page.locator(".pocket-ledger")).not.toContainText(/R\$\s*\d/);
  await page.screenshot({
    path: "docs/screenshots/gestao-diaria-mobile.png",
    fullPage: true,
  });
  await page.goto("/admin/gestao?area=relatorios");
  await page.getByText("Histórico de movimentações", { exact: true }).click();
  await page.getByRole("button", { name: "Este mês", exact: true }).click();
  await expect(page.locator(".movement-row").first()).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Outro período", exact: true }),
  ).toBeVisible();
});

test("virada da meia-noite em Recife atualiza a tela aberta e mostra vazio sem excluir histórico", async ({
  page,
}) => {
  const data = await state(page);
  let requests = 0;
  // O relógio falso corre em tempo real. Começa 29s antes da meia-noite e só
  // é pausado em 02:59:59Z, depois que a página carregou, para que um runner
  // lento do CI não atravesse a virada antes do teste fazer a primeira checagem.
  await page.clock.install({ time: new Date("2026-11-15T02:59:30Z") });
  const snapshot = {
    ...data,
    today: "2026-11-15",
    settings: { ...data.settings, timezone: "America/Recife" },
    payments: [
      {
        id: "antes",
        appointment_id: data.appointments[0].id,
        customer_name: "Antes da meia-noite",
        amount: 900,
        received_at: "2026-11-15T02:59:58Z",
      },
      {
        id: "depois",
        appointment_id: data.appointments[0].id,
        customer_name: "Depois da meia-noite",
        amount: 700,
        received_at: "2026-11-15T03:00:00Z",
      },
    ],
    refunds: [],
    expenses: [],
  };
  await page.route("**/api/snapshot", (route) => {
    requests++;
    return route.fulfill({ json: snapshot });
  });
  await page.goto("/admin/gestao");
  await page.clock.pauseAt(new Date("2026-11-15T02:59:59Z"));
  await expect(page.locator(".ledger-period time")).toHaveAttribute(
    "datetime",
    "2026-11-14",
  );
  await expect(page.locator(".movement-row")).toHaveCount(1);
  await expect(page.locator(".movement-row")).toContainText(
    "Antes da meia-noite",
  );
  await page
    .getByRole("button", { name: "Mostrar valores", exact: true })
    .click();
  await totals(page, 900, 0);
  const previousRequests = requests;
  await page.clock.fastForward(1500);
  await expect(page.locator(".ledger-period time")).toHaveAttribute(
    "datetime",
    "2026-11-15",
  );
  await expect(page.locator(".movement-row")).toHaveCount(1);
  await expect(page.locator(".movement-row")).toContainText(
    "Depois da meia-noite",
  );
  await totals(page, 700, 0);
  expect(requests).toBeGreaterThan(previousRequests);
  await page.clock.setSystemTime(new Date("2026-11-16T12:00:00Z"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator(".ledger-period time")).toHaveAttribute(
    "datetime",
    "2026-11-16",
  );
  await expect(
    page.getByRole("heading", {
      name: "Nenhuma movimentação hoje.",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".movement-row")).toHaveCount(0);
  await totals(page, 0, 0);
  expect(snapshot.payments).toHaveLength(2);
});
