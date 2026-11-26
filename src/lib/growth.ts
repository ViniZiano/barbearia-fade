import { z } from "zod";
import {
  database,
  locked,
  settings,
  type Database,
  type Query,
  isDemo,
} from "./db";
import { availability, workingHours } from "./availability";
import { appointments, bookInTransaction, openFinancialDay } from "./service";
import { audit, fail, id, hash } from "./security";
import { addDay, clock, dayKey, localDate } from "./time";
import type { Row } from "./types";
import { whatsappConfigured } from "./message-config";

const entityId = z.string().min(1).max(100);
const method = z.enum(["pix", "cash", "debit", "credit", "other"]);
export async function growthData(db: Database, days = 30) {
  const s = await settings(db);
  const today = dayKey(new Date(), s.timezone);
  return db.transaction(async (tx) => ({
    professionals: (
      await tx.query("SELECT * FROM professionals ORDER BY id='ph' DESC,name")
    ).rows,
    hours: (
      await tx.query(
        "SELECT * FROM weekly_hours ORDER BY professional_id,weekday",
      )
    ).rows,
    packages: (
      await tx.query(
        "SELECT p.*,s.name AS service_name FROM packages p JOIN services s ON s.id=p.service_id ORDER BY p.name",
      )
    ).rows,
    purchases: (
      await tx.query(`SELECT pp.*,c.name AS customer_name,s.name AS service_name,
      (SELECT count(*)::int FROM package_redemptions pr WHERE pr.purchase_id=pp.id) AS used,
      (SELECT id FROM payments p WHERE p.package_purchase_id=pp.id) AS payment_id
      FROM package_purchases pp JOIN customers c ON c.id=pp.customer_id JOIN services s ON s.id=pp.service_id ORDER BY pp.created_at DESC LIMIT 100`)
    ).rows,
    automations: (
      await tx.query("SELECT * FROM automation_settings WHERE id=1")
    ).rows[0],
    messages: (
      await tx.query(
        "SELECT id,channel,status,attempts,last_error,due_at,sent_at FROM outbound_messages ORDER BY created_at DESC LIMIT 30",
      )
    ).rows,
    connections: {
      email: !!(process.env.SMTP_URL && process.env.MAIL_FROM) && !isDemo(),
      whatsapp: whatsappConfigured() && !isDemo(),
      payment:
        !!(
          process.env.MERCADOPAGO_ACCESS_TOKEN &&
          process.env.MERCADOPAGO_WEBHOOK_SECRET &&
          process.env.APP_URL?.startsWith("https://")
        ) && !isDemo(),
    },
    returning: (
      await tx.query(
        `SELECT c.id,c.name,c.phone,c.communication,max(a.start_at) AS last_visit,count(a.id)::int AS visits,
      (SELECT max(ch.created_at) FROM contact_history ch WHERE ch.customer_id=c.id) AS last_contact
      FROM customers c JOIN appointments a ON a.customer_id=c.id AND a.status='completed'
      WHERE c.phone NOT LIKE 'removed-%' AND NOT EXISTS(SELECT 1 FROM appointments f WHERE f.customer_id=c.id AND f.status IN ('pending','confirmed') AND f.start_at>now())
      GROUP BY c.id HAVING (max(a.start_at) AT TIME ZONE $1)::date <= $2::date-$3::int
      ORDER BY max(a.start_at),c.name LIMIT 100`,
        [s.timezone, today, days],
      )
    ).rows,
    commissions: (
      await tx.query(
        `SELECT a.id,a.professional_id,p.name AS professional_name,c.name AS customer_name,a.start_at,a.commission_basis_points,
      GREATEST(0,COALESCE((SELECT sum(amount) FROM payments WHERE appointment_id=a.id),0)-COALESCE((SELECT sum(r.amount) FROM refunds r JOIN payments pay ON pay.id=r.payment_id WHERE pay.appointment_id=a.id),0))::int AS received,
      COALESCE((SELECT sum(round(pp.amount::numeric/pp.credits)) FROM package_redemptions pr JOIN package_purchases pp ON pp.id=pr.purchase_id WHERE pr.appointment_id=a.id),0)::int AS package_value
      FROM appointments a JOIN professionals p ON p.id=a.professional_id JOIN customers c ON c.id=a.customer_id
      WHERE a.status='completed' AND a.start_at >= $1 AND a.start_at < $2 ORDER BY a.start_at DESC`,
        [
          localDate(today.slice(0, 7) + "-01", 0, s.timezone).toISOString(),
          localDate(addDay(today, 1), 0, s.timezone).toISOString(),
        ],
      )
    ).rows,
  }));
}

export async function preferenceData(db: Query, customerId: string) {
  const exists = (
    await db.query("SELECT id FROM customers WHERE id=$1", [customerId])
  ).rows[0];
  if (!exists) fail("Cliente não encontrado.", 404);
  return {
    preferences: (
      await db.query(
        "SELECT * FROM customer_preferences WHERE customer_id=$1",
        [customerId],
      )
    ).rows[0] || { clipper: "", finish: "", preferences: "", photo_ids: [] },
    contacts: (
      await db.query(
        "SELECT * FROM contact_history WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 10",
        [customerId],
      )
    ).rows,
  };
}

export async function growthAction(
  action: string,
  input: Row,
  userId: string,
  db?: Database,
) {
  return locked(db || (await database()), async (tx) => {
    if (action === "professional") {
      const p = z
        .object({
          id: entityId.optional(),
          name: z.string().trim().min(2).max(100),
          specialty: z.string().max(100).default(""),
          active: z.boolean(),
          commission: z.number().min(0).max(100),
        })
        .parse(input);
      const pid = p.id || id();
      if (pid === "ph" && !p.active)
        fail("O profissional principal deve permanecer ativo.");
      if (
        !p.active &&
        (
          await tx.query(
            "SELECT id FROM appointments WHERE professional_id=$1 AND status IN ('pending','confirmed') AND start_at>now() LIMIT 1",
            [pid],
          )
        ).rows.length
      )
        fail(
          "Resolva os agendamentos futuros antes de desativar este profissional.",
        );
      await tx.query(
        "INSERT INTO professionals(id,name,specialty,active,commission_basis_points) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET name=$2,specialty=$3,active=$4,commission_basis_points=$5",
        [pid, p.name, p.specialty, p.active, Math.round(p.commission * 100)],
      );
      if (pid === "ph")
        await tx.query(
          "UPDATE settings SET value=jsonb_set(value,'{professional}',to_jsonb($1::text)) WHERE id=1",
          [p.name],
        );
      await audit(tx, "professional.saved", pid, userId);
    } else if (action === "hours") {
      const p = z
        .object({
          professionalId: entityId,
          days: z
            .array(
              z
                .object({
                  weekday: z.number().int().min(0).max(6),
                  closed: z.boolean(),
                  opening: z.number().int().min(0).max(1439),
                  closing: z.number().int().min(1).max(1440),
                  break_start: z.number().int().min(0).max(1440),
                  break_end: z.number().int().min(0).max(1440),
                })
                .refine(
                  (v) => v.closing > v.opening && v.break_end >= v.break_start,
                  "Revise o expediente e a pausa.",
                ),
            )
            .length(7)
            .refine((a) => new Set(a.map((v) => v.weekday)).size === 7),
        })
        .parse(input);
      for (const h of p.days)
        await tx.query(
          "INSERT INTO weekly_hours(professional_id,weekday,closed,opening,closing,break_start,break_end) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(professional_id,weekday) DO UPDATE SET closed=$3,opening=$4,closing=$5,break_start=$6,break_end=$7",
          [
            p.professionalId,
            h.weekday,
            h.closed,
            h.opening,
            h.closing,
            h.break_start,
            h.break_end,
          ],
        );
      const future = (
        await tx.query(
          "SELECT start_at,occupied_until FROM appointments WHERE professional_id=$1 AND status IN ('pending','confirmed') AND start_at>now()",
          [p.professionalId],
        )
      ).rows;
      for (const a of future) {
        const date = dayKey(a.start_at, (await settings(tx)).timezone),
          h = await workingHours(tx, date, p.professionalId);
        const from =
          Number(clock(a.start_at, h.timezone).slice(0, 2)) * 60 +
          Number(clock(a.start_at, h.timezone).slice(3));
        const end =
          from +
          (new Date(a.occupied_until).getTime() -
            new Date(a.start_at).getTime()) /
            60000;
        if (
          h.closed ||
          from < h.opening ||
          end > h.closing ||
          (from < h.breakEnd && end > h.breakStart)
        )
          fail(
            "O novo expediente conflita com um atendimento futuro. Remarque esse atendimento primeiro.",
            409,
          );
      }
      await audit(tx, "hours.saved", p.professionalId, userId);
    } else if (action === "preferences") {
      const p = z
        .object({
          customerId: entityId,
          clipper: z.string().max(100),
          finish: z.string().max(200),
          preferences: z.string().max(2000),
          photoIds: z.array(entityId).max(8),
        })
        .parse(input);
      if (
        p.photoIds.length &&
        (
          await tx.query(
            "SELECT id FROM gallery_images WHERE id=ANY($1::text[]) AND consent=true",
            [p.photoIds],
          )
        ).rows.length !== p.photoIds.length
      )
        fail("Selecione imagens autorizadas do acervo.");
      await tx.query(
        "INSERT INTO customer_preferences(customer_id,clipper,finish,preferences,photo_ids) VALUES($1,$2,$3,$4,$5) ON CONFLICT(customer_id) DO UPDATE SET clipper=$2,finish=$3,preferences=$4,photo_ids=$5,updated_at=now()",
        [
          p.customerId,
          p.clipper,
          p.finish,
          p.preferences,
          JSON.stringify(p.photoIds),
        ],
      );
      await audit(tx, "customer.preferences_saved", p.customerId, userId);
    } else if (action === "contact") {
      const p = z
        .object({
          customerId: entityId,
          channel: z.enum(["whatsapp", "phone", "email"]),
          note: z.string().trim().min(3).max(500),
        })
        .parse(input);
      const c = (
        await tx.query("SELECT communication FROM customers WHERE id=$1", [
          p.customerId,
        ])
      ).rows[0];
      if (!c?.communication)
        fail("Este cliente não autorizou contato sobre novidades e retorno.");
      await tx.query(
        "INSERT INTO contact_history(id,customer_id,channel,note,user_id) VALUES($1,$2,$3,$4,$5)",
        [id(), p.customerId, p.channel, p.note, userId],
      );
      await audit(tx, "customer.contacted", p.customerId, userId);
    } else if (action === "recurrence") {
      const p = z
        .object({
          customerId: entityId,
          serviceIds: z.array(entityId).min(1).max(8),
          professionalId: entityId,
          start: z.iso.datetime({ offset: true }),
          intervalDays: z.number().int().min(7).max(60),
          count: z.number().int().min(2).max(12),
          key: z.string().min(16).max(100),
        })
        .parse(input);
      const fingerprint = hash(JSON.stringify(p));
      const prior = (
        await tx.query("SELECT * FROM idempotency WHERE key=$1", [
          `recurrence:${p.key}`,
        ])
      ).rows[0];
      if (prior) {
        if (prior.fingerprint !== fingerprint)
          fail("Requisição já utilizada com outros dados.", 409);
        return prior.response;
      }
      const c = (
        await tx.query("SELECT * FROM customers WHERE id=$1", [p.customerId])
      ).rows[0];
      if (!c) fail("Cliente não encontrado.", 404);
      const s = await settings(tx),
        date = dayKey(p.start, s.timezone),
        hh = clock(p.start, s.timezone),
        minutes = Number(hh.slice(0, 2)) * 60 + Number(hh.slice(3));
      const recurrence = id(),
        ids: string[] = [];
      for (let i = 0; i < p.count; i++) {
        const start = localDate(
          addDay(date, i * p.intervalDays),
          minutes,
          s.timezone,
        ).toISOString();
        const r = await bookInTransaction(
          tx,
          { ...c, ...p, start, source: "manual", key: `${p.key}:${i}` },
          userId,
        );
        await tx.query(
          "UPDATE appointments SET recurrence_id=COALESCE(recurrence_id,$1) WHERE id=$2",
          [recurrence, r.id],
        );
        ids.push(r.id);
      }
      await audit(tx, "recurrence.created", ids[0], userId, {
        count: p.count,
        intervalDays: p.intervalDays,
      });
      await tx.query(
        "INSERT INTO idempotency(key,fingerprint,response) VALUES($1,$2,$3)",
        [`recurrence:${p.key}`, fingerprint, JSON.stringify({ ok: true, ids })],
      );
      return { ok: true, ids };
    } else if (action === "package") {
      const p = z
        .object({
          id: entityId.optional(),
          name: z.string().trim().min(2).max(100),
          serviceId: entityId,
          credits: z.number().int().min(1).max(100),
          price: z.number().int().min(1).max(10000000),
          validityDays: z.number().int().min(1).max(730),
          active: z.boolean(),
        })
        .parse(input);
      const pid = p.id || id();
      await tx.query(
        "INSERT INTO packages(id,name,service_id,credits,price,validity_days,active) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET name=$2,service_id=$3,credits=$4,price=$5,validity_days=$6,active=$7",
        [
          pid,
          p.name,
          p.serviceId,
          p.credits,
          p.price,
          p.validityDays,
          p.active,
        ],
      );
      await audit(tx, "package.saved", pid, userId);
    } else if (action === "purchase") {
      const p = z
        .object({
          packageId: entityId,
          customerId: entityId,
          method,
          key: z.string().min(16).max(100),
        })
        .parse(input);
      const old = (
        await tx.query(
          "SELECT * FROM package_purchases WHERE idempotency_key=$1",
          [p.key],
        )
      ).rows[0];
      if (old) {
        if (old.package_id !== p.packageId || old.customer_id !== p.customerId)
          fail("Requisição já utilizada.", 409);
        return { ok: true, id: old.id };
      }
      const pkg = (
        await tx.query("SELECT * FROM packages WHERE id=$1 AND active=true", [
          p.packageId,
        ])
      ).rows[0];
      if (!pkg) fail("Pacote indisponível.");
      const s = await settings(tx);
      await openFinancialDay(tx, dayKey(new Date(), s.timezone));
      const pid = id();
      await tx.query(
        "INSERT INTO package_purchases(id,package_id,customer_id,name,service_id,credits,amount,expires_at,idempotency_key,user_id) VALUES($1,$2,$3,$4,$5,$6,$7,now()+$8::int*interval '1 day',$9,$10)",
        [
          pid,
          p.packageId,
          p.customerId,
          pkg.name,
          pkg.service_id,
          pkg.credits,
          pkg.price,
          pkg.validity_days,
          p.key,
          userId,
        ],
      );
      await tx.query(
        "INSERT INTO payments(id,package_purchase_id,amount,method,user_id,idempotency_key) VALUES($1,$2,$3,$4,$5,$6)",
        [id(), pid, pkg.price, p.method, userId, p.key],
      );
      await audit(tx, "package.purchased", pid, userId, { amount: pkg.price });
    } else if (action === "redeem") {
      const p = z
        .object({ purchaseId: entityId, appointmentId: entityId })
        .parse(input);
      const purchase = (
        await tx.query(
          "SELECT pp.*,(SELECT count(*) FROM package_redemptions WHERE purchase_id=pp.id)::int AS used FROM package_purchases pp WHERE pp.id=$1 AND pp.revoked_at IS NULL AND pp.expires_at>now()",
          [p.purchaseId],
        )
      ).rows[0];
      const a = (await appointments(tx)).find((a) => a.id === p.appointmentId);
      if (
        !purchase ||
        !a ||
        purchase.customer_id !== a.customer_id ||
        a.status !== "completed"
      )
        fail(
          "Escolha um atendimento concluído deste cliente e um pacote válido.",
        );
      const item = (
        await tx.query(
          "SELECT s.* FROM appointment_services s WHERE s.appointment_id=$1 AND s.service_id=$2 AND NOT EXISTS(SELECT 1 FROM package_redemptions r WHERE r.appointment_service_id=s.id)",
          [a.id, purchase.service_id],
        )
      ).rows[0];
      if (!item) fail("Este atendimento não tem serviço elegível disponível.");
      if (purchase.used >= purchase.credits)
        fail("Este pacote não tem créditos disponíveis.");
      if (a.total - a.discount - a.paid < item.price)
        fail(
          "O serviço já está pago ou recebeu desconto. Revise o recebimento antes de usar o pacote.",
        );
      await tx.query(
        "INSERT INTO package_redemptions(id,purchase_id,appointment_id,appointment_service_id,amount,user_id) VALUES($1,$2,$3,$4,$5,$6)",
        [id(), purchase.id, a.id, item.id, item.price, userId],
      );
      await audit(tx, "package.redeemed", purchase.id, userId, {
        appointmentId: a.id,
      });
    } else if (action === "revoke-package") {
      const p = z
        .object({
          purchaseId: entityId,
          reason: z.string().min(3).max(300),
          key: z.string().min(16).max(100),
        })
        .parse(input);
      const pkg = (
        await tx.query("SELECT * FROM package_purchases WHERE id=$1", [
          p.purchaseId,
        ])
      ).rows[0];
      if (!pkg) fail("Pacote não encontrado.", 404);
      if (pkg.revoked_at) return { ok: true };
      if (
        (
          await tx.query(
            "SELECT id FROM package_redemptions WHERE purchase_id=$1 LIMIT 1",
            [pkg.id],
          )
        ).rows.length
      )
        fail(
          "Pacotes já utilizados exigem conciliação assistida; a devolução automática só aceita pacotes sem uso.",
        );
      const pay = (
        await tx.query("SELECT * FROM payments WHERE package_purchase_id=$1", [
          pkg.id,
        ])
      ).rows[0];
      await openFinancialDay(
        tx,
        dayKey(new Date(), (await settings(tx)).timezone),
      );
      await tx.query(
        "UPDATE package_purchases SET revoked_at=now() WHERE id=$1",
        [pkg.id],
      );
      await tx.query(
        "INSERT INTO refunds(id,payment_id,amount,reason,user_id,idempotency_key) VALUES($1,$2,$3,$4,$5,$6)",
        [id(), pay.id, pay.amount, p.reason, userId, p.key],
      );
      await audit(tx, "package.revoked", pkg.id, userId);
    } else if (action === "automations") {
      const p = z
        .object({
          reminders: z.boolean(),
          reminderHours: z.number().int().min(1).max(72),
          channel: z.enum(["email", "whatsapp"]),
          waitlist: z.boolean(),
          depositPercent: z.number().int().min(0).max(100),
        })
        .parse(input);
      if (
        (p.reminders || p.waitlist) &&
        !isDemo() &&
        (p.channel === "email"
          ? !(process.env.SMTP_URL && process.env.MAIL_FROM)
          : !whatsappConfigured())
      )
        fail("Configure o canal de envio no servidor antes de ativá-lo.");
      if (p.waitlist && p.channel !== "whatsapp")
        fail("Selecione o canal WhatsApp para os avisos de vagas.");
      if (
        p.depositPercent > 0 &&
        !isDemo() &&
        !(
          process.env.MERCADOPAGO_ACCESS_TOKEN &&
          process.env.MERCADOPAGO_WEBHOOK_SECRET
        )
      )
        fail("Configure o Mercado Pago no servidor antes de ativar o sinal.");
      await tx.query(
        "UPDATE automation_settings SET reminders=$1,reminder_hours=$2,channel=$3,waitlist=$4,deposit_percent=$5 WHERE id=1",
        [p.reminders, p.reminderHours, p.channel, p.waitlist, p.depositPercent],
      );
      await audit(tx, "automations.saved", "1", userId);
    } else if (action === "retry-message") {
      const mid = entityId.parse(input.id);
      await tx.query(
        "UPDATE outbound_messages SET status='queued',attempts=0,last_error=NULL WHERE id=$1 AND status='failed'",
        [mid],
      );
      await audit(tx, "message.retry_requested", mid, userId);
    } else fail("Ação não encontrada.", 404);
    return { ok: true };
  });
}
