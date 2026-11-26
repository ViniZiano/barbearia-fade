import { createHmac, timingSafeEqual } from "node:crypto";
import { isDemo, locked, settings, type Database } from "./db";
import { reservation, appointments, openFinancialDay } from "./service";
import { audit, fail, id } from "./security";
import { dayKey } from "./time";
import type { Row } from "./types";

export function paymentConfigured() {
  return (
    !isDemo() &&
    !!(
      process.env.MERCADOPAGO_ACCESS_TOKEN &&
      process.env.MERCADOPAGO_WEBHOOK_SECRET &&
      process.env.APP_URL?.startsWith("https://")
    )
  );
}
async function mercado(path: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.mercadopago.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok)
    fail("Não foi possível conectar ao pagamento. Tente novamente.", 502);
  return r.json();
}
export async function createDeposit(db: Database, token: string) {
  if (!paymentConfigured())
    fail("O pagamento online ainda não está disponível.", 503);
  // Persist the order before contacting the provider so a timeout retains the same external reference.
  const intent = await locked(db, async (tx) => {
    const { appointment: a } = await reservation(tx, token);
    if (
      !["pending", "confirmed"].includes(a.status) ||
      new Date(a.start_at) <= new Date()
    )
      fail("Esta reserva não está disponível para sinal.");
    const config = (
      await tx.query(
        "SELECT deposit_percent FROM automation_settings WHERE id=1",
      )
    ).rows[0];
    if (!config.deposit_percent) fail("Sinal desativado.");
    const amount = Math.min(
      Math.ceil(((a.total - a.discount) * config.deposit_percent) / 100),
      a.total - a.discount - a.paid,
    );
    if (amount <= 0) fail("Não há saldo pendente.");
    if (
      (
        await tx.query(
          "SELECT id FROM deposit_orders WHERE appointment_id=$1 AND status='paid' LIMIT 1",
          [a.id],
        )
      ).rows.length
    )
      fail("O sinal desta reserva já foi recebido.");
    let order = (
      await tx.query(
        "SELECT * FROM deposit_orders WHERE appointment_id=$1 AND status='pending' ORDER BY created_at DESC LIMIT 1",
        [a.id],
      )
    ).rows[0];
    if (order?.checkout_url)
      return {
        url: order.checkout_url,
        oid: order.id,
        amount: order.amount,
        start: a.start_at,
      };
    const oid = order?.id || id();
    if (!order) {
      await tx.query(
        "INSERT INTO deposit_orders(id,appointment_id,amount) VALUES($1,$2,$3)",
        [oid, a.id, amount],
      );
      order = { id: oid, amount };
    }
    return { url: null, oid, amount: order.amount, start: a.start_at };
  });
  if (intent.url) return { url: intent.url };
  const oid = intent.oid;
  const origin = new URL(process.env.APP_URL!).origin;
  const pref = await mercado("/checkout/preferences", {
    method: "POST",
    headers: { "X-Idempotency-Key": oid },
    body: JSON.stringify({
      items: [
        {
          id: oid,
          title: "Sinal do atendimento · Fade",
          quantity: 1,
          currency_id: "BRL",
          unit_price: intent.amount / 100,
        },
      ],
      external_reference: oid,
      notification_url: `${origin}/api/payments/webhook`,
      back_urls: {
        success: `${origin}/reserva/${token}`,
        pending: `${origin}/reserva/${token}`,
        failure: `${origin}/reserva/${token}`,
      },
      auto_return: "approved",
      expires: true,
      expiration_date_to: new Date(intent.start).toISOString(),
    }),
  });
  const checkout = new URL(pref.init_point);
  if (
    checkout.protocol !== "https:" ||
    !/(^|\.)mercadopago\.(com|com\.br)$/.test(checkout.hostname)
  )
    fail("Endereço de pagamento inválido.", 502);
  await locked(db, async (tx) => {
    await tx.query(
      "UPDATE deposit_orders SET provider_id=$1,checkout_url=$2 WHERE id=$3 AND checkout_url IS NULL",
      [String(pref.id), checkout.href, oid],
    );
    await audit(tx, "deposit.checkout_created", oid, "visitor", {
      amount: intent.amount,
    });
  });
  return { url: checkout.href };
}
export function verifyPaymentSignature(
  dataId: string,
  requestId: string,
  signature: string,
  secret: string,
) {
  const parts = Object.fromEntries(
    signature.split(",").map((v) => v.trim().split("=")),
  );
  if (
    !parts.ts ||
    !/^\d+$/.test(parts.ts) ||
    !parts.v1 ||
    !/^[a-f0-9]{64}$/i.test(parts.v1) ||
    !dataId ||
    !requestId
  )
    return false;
  const digest = createHmac("sha256", secret)
    .update(
      `id:${dataId.toLowerCase()};request-id:${requestId};ts:${parts.ts};`,
    )
    .digest();
  const supplied = Buffer.from(parts.v1, "hex");
  return supplied.length === digest.length && timingSafeEqual(digest, supplied);
}
export async function reconcileDeposit(db: Database, payment: Row) {
  if (payment.status !== "approved") return { ok: true };
  return locked(db, async (tx) => {
    const oid = String(payment.external_reference || ""),
      order = (
        await tx.query("SELECT * FROM deposit_orders WHERE id=$1", [oid])
      ).rows[0];
    if (!order) fail("Pedido não encontrado.", 404);
    const amount = Math.round(Number(payment.transaction_amount) * 100);
    if (payment.currency_id !== "BRL" || amount !== order.amount)
      fail("O valor recebido não corresponde ao sinal.", 409);
    const key = `mercadopago:${payment.id}`;
    if (
      (
        await tx.query("SELECT id FROM payments WHERE idempotency_key=$1", [
          key,
        ])
      ).rows.length
    )
      return { ok: true };
    const a = (await appointments(tx)).find(
      (a) => a.id === order.appointment_id,
    );
    if (!a) fail("Atendimento não encontrado.", 404);
    // A payment after cancellation is still money received and must remain visible for refund.
    await openFinancialDay(
      tx,
      dayKey(new Date(), (await settings(tx)).timezone),
    );
    await tx.query(
      "INSERT INTO users(id,name,email,password_hash,role) VALUES('payment-service','Pagamentos online','payments@system.invalid','disabled','staff') ON CONFLICT(id) DO NOTHING",
    );
    const method =
      payment.payment_type_id === "credit_card"
        ? "credit"
        : payment.payment_type_id === "debit_card"
          ? "debit"
          : "pix";
    await tx.query(
      "INSERT INTO payments(id,appointment_id,amount,method,user_id,idempotency_key) VALUES($1,$2,$3,$4,'payment-service',$5)",
      [id(), a.id, amount, method, key],
    );
    await tx.query(
      "UPDATE deposit_orders SET status='paid',paid_at=now() WHERE id=$1",
      [oid],
    );
    if (a.status === "pending")
      await tx.query("UPDATE appointments SET status='confirmed' WHERE id=$1", [
        a.id,
      ]);
    await audit(tx, "deposit.paid", oid, "payment-service", {
      amount,
      paymentId: String(payment.id),
      requiresReview:
        ["cancelled", "no_show"].includes(a.status) ||
        amount > a.total - a.discount - a.paid,
    });
    return { ok: true };
  });
}
export async function handlePaymentWebhook(db: Database, req: Request) {
  if (!paymentConfigured()) fail("Pagamento indisponível.", 503);
  const dataId = new URL(req.url).searchParams.get("data.id") || "";
  if (
    !/^[a-z0-9-]{1,100}$/i.test(dataId) ||
    !verifyPaymentSignature(
      dataId,
      req.headers.get("x-request-id") || "",
      req.headers.get("x-signature") || "",
      process.env.MERCADOPAGO_WEBHOOK_SECRET!,
    )
  )
    fail("Assinatura inválida.", 401);
  const payment = await mercado(`/v1/payments/${encodeURIComponent(dataId)}`);
  return reconcileDeposit(db, payment);
}
