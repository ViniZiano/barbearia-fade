import {
  test,
  expect,
  type Page,
  type APIRequestContext,
} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { authFixtures } from "./auth-fixtures";
import { addDay, dayKey } from "../src/lib/time";
const origin = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3110",
  password = "Minha conta pessoal 2026";
let sequence = 0;
const phone = () =>
  "819" + String((Date.now() % 10000000) + ++sequence).padStart(8, "0");
async function post(request: APIRequestContext, path: string, data: unknown) {
  return request.post("/api/" + path, { headers: { Origin: origin }, data });
}
async function register(page: Page, name = "Lucas Conta", number = phone()) {
  // Existing verified/legacy fixtures are seeded before Next starts; no auth backdoors.
  const names = [
    "Lucas Conta",
    "Lucas Reserva Conta",
    "Lucas Vínculo",
    "Outra Conta",
    "Lucas Recuperação",
    "Lucas Perfil",
    "Lucas Sessão",
    "Lucas Depois",
    "Lucas Retomada",
  ];
  const index = names.indexOf(name);
  if (index < 0) throw Error("Unknown fixture");
  const r = await post(page.request, "client/login", {
    phone: "81977" + String(index).padStart(6, "0"),
    password,
  });
  expect(r.ok(), await r.text()).toBe(true);
  const result = await r.json();
  const updated = await post(page.request, "client/profile", {
    name,
    phone: number,
    email: result.account.email,
    communication: false,
    password,
  });
  expect(updated.ok(), await updated.text()).toBe(true);
  return {
    ...result,
    phone: number,
    recoveryCode: `PH-fixture-client-recovery-code-${index}-0123456789abcdef`,
  };
}
async function target(page: Page, offset = 18) {
  const info = await (await page.request.get("/api/public")).json(),
    service = info.services.find((s: any) => s.name === "Corte masculino");
  let date = addDay(dayKey(new Date(), info.settings.timezone), offset);
  for (let i = 0; i < 7; i++) {
    const slots = (
      await (
        await page.request.get(`/api/slots?date=${date}&services=${service.id}`)
      ).json()
    ).slots;
    if (slots.length) return { date, slots, service };
    date = addDay(date, 1);
  }
  throw Error("Não existem horários no período isolado de teste.");
}
async function bookGuest(page: Page, number = phone(), offset = 23) {
  const t = await target(page, offset),
    input = {
      name: "Reserva visitante anterior",
      phone: number,
      email: "",
      serviceIds: [t.service.id],
      start: t.slots[0],
      key: randomUUID(),
    };
  const r = await post(page.request, "book", input);
  expect(r.ok(), await r.text()).toBe(true);
  return { ...(await r.json()), phone: number, target: t };
}
async function selectPublic(page: Page, offset = 18) {
  await page.goto("/agendar");
  const t = await target(page, offset);
  await page.getByRole("button", { name: /Corte masculino/ }).click();
  await page
    .getByRole("button", { name: "Escolher horário", exact: true })
    .click();
  await page.getByRole("button", { name: "Escolher outra data" }).click();
  await page.getByRole("textbox", { name: "Data do atendimento" }).fill(t.date);
  await page.locator(".public-slots .slot").first().click();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  return t;
}
async function scan(page: Page) {
  const result = await new AxeBuilder({ page }).analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
}
async function capture(page: Page, name: string) {
  for (const [device, width, height] of [
    ["desktop", 1440, 1000],
    ["mobile", 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({
      path: `docs/screenshots/conta-${name}-${device}.png`,
      fullPage: true,
    });
  }
}
test.beforeEach(async ({ page, request }) => {
  expect((await (await request.get("/api/public")).json()).demo).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
});
test("signup requires email proof and preserves protected client session", async ({
  page,
  context,
}) => {
  await page.goto("/cliente/cadastro");
  await expect(
    page.getByRole("heading", { name: "Crie sua conta" }),
  ).toBeVisible();
  await expect(
    page
      .locator('[data-auth-form][data-active="true"]')
      .getByLabel("E-mail", { exact: true }),
  ).toHaveAttribute("required", "");
  await expect(
    page.getByRole("button", { name: "Criar minha conta", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Continuar com Google" }),
  ).toBeDisabled();
  expect(
    (
      await post(page.request, "client/register", {
        name: "Teste",
        email: "valid@example.invalid",
        phone: phone(),
        password,
      })
    ).status(),
  ).toBe(503);
  expect(
    (await (await page.request.get("/api/client/me")).json()).account,
  ).toBeNull();
  await scan(page);
  await capture(page, "cadastro");
  // A real pending signup token is prepared in the isolated database, not exposed by the application.
  await page.goto("/cliente/verificar?token=" + authFixtures.signupToken);
  await page
    .getByRole("button", { name: "Confirmar e acessar minha conta" })
    .click();
  await expect(page.getByRole("heading", { name: /Lucas/ })).toBeVisible();
  const session = (await context.cookies()).find(
    (c) => c.name === "ph_client_session",
  )!;
  expect(session.httpOnly).toBe(true);
  expect(session.sameSite).toBe("Lax");
  const me = await (await page.request.get("/api/client/me")).json();
  expect(me.account.email).toBe("signup-e2e@example.invalid");
  expect(me.account).not.toHaveProperty("password_hash");
  expect(
    (await (await page.request.get("/api/client/dashboard")).json())
      .appointments,
  ).toHaveLength(0);
  expect(
    (
      await post(page.request, "client/verify", {
        token: authFixtures.signupToken,
      })
    ).status(),
  ).toBe(400);
  await page.reload();
  await expect(page.getByRole("heading", { name: /Lucas/ })).toBeVisible();
});

test("agendamento autenticado preenche dados e integra Minha Conta, agenda e notificação do PH", async ({
  page,
  browser,
}) => {
  const account = await register(page, "Lucas Reserva Conta");
  const t = await selectPublic(page, 31);
  await expect(page.getByLabel("Nome completo", { exact: true })).toHaveValue(
    "Lucas Reserva Conta",
  );
  await expect(
    page.getByLabel("WhatsApp com DDD", { exact: true }),
  ).toHaveValue(/\(81\)/);
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  await scan(page);
  await capture(page, "agendamento-preenchido");
  await page
    .getByRole("button", { name: "Revisar agendamento", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar horário", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Reserva recebida!" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Ver todos meus agendamentos" }).click();
  await expect(
    page.getByRole("heading", { name: "Olá, Lucas." }),
  ).toBeVisible();
  await expect(page.locator("article")).toContainText("Corte masculino");
  await expect(page.locator("article")).toContainText("Pendente");
  await expect(page.locator("article")).toContainText("R$ 45,00");
  await scan(page);
  await capture(page, "proximo");
  const own = await (await page.request.get("/api/client/dashboard")).json();
  expect(own.appointments).toHaveLength(1);
  const admin = await browser.newContext({
      baseURL: origin,
      reducedMotion: "reduce",
      viewport: { width: 1440, height: 1000 },
    }),
    ph = await admin.newPage();
  try {
    await ph.goto("/admin/login");
    await ph.getByRole("button", { name: "Explorar demonstração" }).click();
    await ph.locator(".product-home").waitFor();
    await ph
      .getByRole("button", { name: "Mostrar valores", exact: true })
      .click();
    await ph.getByRole("button", { name: /^Notificações/ }).click();
    const row = ph
      .getByRole("dialog", { name: "Notificações", exact: true })
      .locator("[data-notification-id]")
      .filter({ hasText: "Lucas Reserva Conta" });
    await expect(row).toContainText("Corte masculino");
    await expect(row).toContainText("Valor previsto: R$ 45,00");
    await expect(row).toContainText("Pendente");
    await row.getByRole("button").first().click();
    await expect(
      ph.getByRole("region", { name: "Atendimento", exact: true }),
    ).toContainText("Lucas Reserva Conta");
    const snapshot = await (await ph.request.get("/api/snapshot")).json();
    expect(
      snapshot.appointments.find((a: any) => a.id === own.appointments[0].id)
        .client_account_id,
    ).toBe(account.account.id);
  } finally {
    await admin.close();
  }
});
test("reserva visitante não é vinculada pelo telefone; link pessoal permite associação explícita", async ({
  page,
}) => {
  const number = phone(),
    guest = await bookGuest(page, number, 24);
  await register(page, "Lucas Vínculo", number);
  expect(
    (await (await page.request.get("/api/client/dashboard")).json())
      .appointments,
  ).toHaveLength(0);
  await page.goto("/cliente");
  await page.getByText("Adicionar reserva anterior", { exact: true }).click();
  await page
    .getByLabel("Link da reserva", { exact: true })
    .fill(origin + "/reserva/" + guest.token);
  await page.getByRole("button", { name: "Adicionar à Minha Conta" }).click();
  await expect(page.getByRole("status")).toContainText("Reserva adicionada");
  await expect(page.locator("article")).toContainText("Corte masculino");
  await page.reload();
  await expect(page.locator("article")).toContainText("Corte masculino");
  const another = await page
      .context()
      .browser()!
      .newContext({ baseURL: origin }),
    other = await another.newPage();
  try {
    await register(other, "Outra Conta");
    const denied = await post(other.request, "client/claim", {
      token: guest.token,
    });
    expect(denied.status()).toBe(404);
    const cancel = await post(other.request, "client/appointment", {
      id: guest.id,
      action: "cancel",
    });
    expect(cancel.status()).toBe(404);
    const slots = await other.request.get(
      `/api/client/slots?id=${guest.id}&date=${guest.target.date}`,
    );
    expect(slots.status()).toBe(404);
    expect(
      (await (await other.request.get("/api/client/dashboard")).json())
        .appointments,
    ).toHaveLength(0);
  } finally {
    await another.close();
  }
});
test("visitante conclui e cria conta depois sem perder a reserva; remarca e cancela pelo painel pessoal", async ({
  page,
}) => {
  await selectPublic(page, 35);
  await page.getByLabel("Nome completo", { exact: true }).fill("Lucas Depois");
  await page.getByLabel("WhatsApp com DDD", { exact: true }).fill(phone());
  await page
    .getByRole("button", { name: "Revisar agendamento", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar horário", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Reserva recebida!" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Salvar na Minha Conta" }).click();
  await expect(
    page.getByRole("heading", { name: "Crie sua conta" }),
  ).toBeVisible();
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue(
    "Lucas Depois",
  );
  // Mail is deliberately unavailable in demo; authenticate an existing client and explicitly claim the personal capability.
  await register(page, "Lucas Depois");
  const proof = await page.evaluate(
    () => JSON.parse(sessionStorage.getItem("ph-confirmation")!).token,
  );
  expect(
    (await post(page.request, "client/claim", { token: proof })).ok(),
  ).toBe(true);
  await page.goto("/cliente");
  await expect(page.locator("article")).toContainText("Corte masculino");
  await page.getByRole("button", { name: "Remarcar", exact: true }).click();
  const slots = page
    .getByRole("region", { name: "Escolher novo horário" })
    .getByRole("button", { name: /^\d\d:\d\d$/ });
  await slots.nth(2).click();
  await scan(page);
  await capture(page, "remarcar");
  await page.getByRole("button", { name: "Confirmar novo horário" }).click();
  await expect(page.getByRole("status")).toContainText("Novo horário salvo");
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByRole("button", { name: "Confirmar cancelamento" }).click();
  await expect(page.getByRole("status")).toContainText("Agendamento cancelado");
  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByText("Cancelado", { exact: true })).toBeVisible();
  await scan(page);
  await capture(page, "historico");
  await page
    .getByRole("button", { name: "Sair da Minha Conta", exact: true })
    .click();
  await page.getByRole("button", { name: "Criar conta", exact: true }).click();
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("");
  await expect(
    page.getByLabel("WhatsApp com DDD", { exact: true }),
  ).toHaveValue("");
});
test("recuperação usa código guardado, revoga sessões e não envia mensagens fictícias", async ({
  page,
  browser,
}) => {
  const a = await register(page, "Lucas Recuperação");
  const other = await browser.newContext({ baseURL: origin });
  try {
    expect(
      (
        await post(other.request, "client/login", { phone: a.phone, password })
      ).ok(),
    ).toBe(true);
    await post(page.request, "client/logout", {});
    await page.goto("/cliente/recuperar");
    await page.getByLabel("WhatsApp com DDD", { exact: true }).fill(a.phone);
    await page
      .getByLabel("Código de recuperação", { exact: true })
      .fill(a.recoveryCode);
    await page
      .getByLabel("Nova senha", { exact: true })
      .fill("Minha senha nova pessoal 2027");
    await page
      .getByRole("button", { name: "Atualizar senha", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Guarde seu código." }),
    ).toBeVisible();
    expect(
      (await (await other.request.get("/api/client/me")).json()).account,
    ).toBe(null);
    await page
      .getByRole("button", { name: "Ir para entrar", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Entrar com WhatsApp", exact: true })
      .click();
    await page
      .locator('[data-auth-form][data-active="true"]')
      .getByLabel("WhatsApp com DDD", { exact: true })
      .fill(a.phone);
    await page
      .locator('[data-auth-form][data-active="true"]')
      .getByLabel("Senha", { exact: true })
      .fill("Minha senha nova pessoal 2027");
    await page
      .getByRole("button", { name: "Entrar na Minha Conta", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Olá, Lucas." }),
    ).toBeVisible();
    const reused = await post(page.request, "client/recover", {
      phone: a.phone,
      recoveryCode: a.recoveryCode,
      password,
    });
    expect(reused.status()).toBe(400);
  } finally {
    await other.close();
  }
});
test("perfil, exportação e encerramento mantêm dados operacionais e funcionam em diferentes larguras", async ({
  page,
}) => {
  const a = await register(page, "Lucas Perfil");
  await page.goto("/cliente");
  await page.getByRole("button", { name: "Perfil", exact: true }).click();
  const form = page.locator("form").first();
  await form
    .getByLabel("Nome", { exact: true })
    .fill("Lucas Perfil Atualizado");
  await form.getByLabel("Senha atual", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Salvar perfil" }).click();
  await expect(page.getByRole("status")).toContainText("Perfil atualizado");
  await scan(page);
  for (const width of [320, 375, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await capture(page, "perfil");
  await page.getByText("Seus dados e sua conta", { exact: true }).click();
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar meus dados" }).click();
  expect((await file).suggestedFilename()).toBe("fade-meus-dados.json");
  const exported = await (await page.request.get("/api/client/export")).json();
  expect(JSON.stringify(exported)).not.toContain("password_hash");
  await page
    .getByLabel("Senha para encerrar a conta", { exact: true })
    .fill(password);
  await page
    .getByRole("checkbox", { name: "Confirmo que quero encerrar minha conta." })
    .check();
  await page
    .getByRole("button", { name: "Encerrar minha conta", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Conta encerrada");
  expect(
    (await (await page.request.get("/api/client/me")).json()).account,
  ).toBe(null);
  expect(
    (
      await post(page.request, "client/login", { phone: a.phone, password })
    ).status(),
  ).toBe(401);
});
test("autorização, CSRF e sessão expirada bloqueiam operações sem criar reserva silenciosamente", async ({
  page,
  request,
}) => {
  expect((await request.get("/api/client/dashboard")).status()).toBe(401);
  expect((await request.get("/api/client/export")).status()).toBe(401);
  const a = await register(page, "Lucas Sessão");
  expect((await page.request.get("/api/snapshot")).status()).toBe(401);
  expect((await page.request.get("/api/notifications")).status()).toBe(401);
  expect(
    (
      await page.request.post("/api/client/profile", {
        headers: { Origin: "https://invalid.example" },
        data: {},
      })
    ).status(),
  ).toBe(403);
  await selectPublic(page, 40);
  await expect(page.getByLabel("Nome completo", { exact: true })).toHaveValue(
    "Lucas Sessão",
  );
  await page
    .getByRole("button", { name: "Revisar agendamento", exact: true })
    .click();
  await post(page.request, "client/logout", {});
  await page
    .getByRole("button", { name: "Confirmar horário", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Quase pronto!" }),
  ).toBeVisible();
  await expect(page.locator(".error[role=alert]")).toContainText(
    "Entre novamente",
  );
  await expect(
    page.getByRole("heading", { name: "Reserva recebida!" }),
  ).toHaveCount(0);
  await post(page.request, "client/login", { phone: a.phone, password });
  expect(
    (await (await page.request.get("/api/client/dashboard")).json())
      .appointments,
  ).toHaveLength(0);
});

test("signup preserves a selection and authenticated resume creates one real appointment", async ({
  page,
}) => {
  const t = await selectPublic(page, 43);
  await page
    .getByText("J\u00e1 tem conta? Entre para preencher seus dados.", {
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Criar conta e manter este hor\u00e1rio" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Crie sua conta" }),
  ).toBeVisible();
  const draft = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("ph-booking-draft")!),
  );
  expect(draft.date).toBe(t.date);
  expect(draft.services).toEqual([t.service.id]);
  expect(draft).not.toHaveProperty("phone");
  await register(page, "Lucas Retomada");
  await page.goto("/cliente");
  await page.getByRole("link", { name: "Retomar meu agendamento" }).click();
  await expect(
    page.getByRole("heading", { name: "Quase pronto!" }),
  ).toBeVisible();
  await expect(page.getByLabel("Nome completo", { exact: true })).toHaveValue(
    "Lucas Retomada",
  );
  await page
    .getByRole("button", { name: "Revisar agendamento", exact: true })
    .click();
  let payload: any;
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/book") && r.method() === "POST") {
      payload = r.postDataJSON();
      requests++;
    }
  });
  await page
    .getByRole("button", { name: "Confirmar hor\u00e1rio", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Reserva recebida!" }),
  ).toBeVisible();
  expect(requests).toBe(1);
  expect(payload.key).toBe(draft.key);
  const again = await post(page.request, "book", payload);
  expect(again.ok()).toBe(true);
  const dashboard = await (
    await page.request.get("/api/client/dashboard")
  ).json();
  expect(dashboard.appointments).toHaveLength(1);
  expect(dashboard.appointments[0].id).toBe((await again.json()).id);
  expect(
    await page.evaluate(() => localStorage.getItem("ph-booking-draft")),
  ).toBeNull();
});

test("resume revalidates an occupied slot without silently reserving another one", async ({
  page,
}) => {
  const t = await selectPublic(page, 46);
  await page
    .getByText("J\u00e1 tem conta? Entre para preencher seus dados.", {
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Criar conta e manter este hor\u00e1rio" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Crie sua conta" }),
  ).toBeVisible();
  const draft = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("ph-booking-draft")!),
  );
  const occupied = await post(page.request, "book", {
    name: "Outra pessoa",
    phone: phone(),
    email: "",
    serviceIds: [t.service.id],
    start: draft.start,
    key: randomUUID(),
  });
  expect(occupied.ok(), await occupied.text()).toBe(true);
  await page.goto("/agendar");
  await expect(
    page.getByRole("heading", { name: "Escolha seu hor\u00e1rio" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "O hor\u00e1rio selecionado ficou indispon\u00edvel. Escolha outro para continuar.",
      { exact: true },
    ),
  ).toBeVisible();
  expect(
    (await (await page.request.get("/api/client/me")).json()).account,
  ).toBeNull();
});
