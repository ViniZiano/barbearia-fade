import { emitNotification, notificationAction } from "./notifications";
import { z } from "zod";
import {
  database,
  locked,
  settings,
  type Query,
  type Database,
  isDemo,
} from "./db";
import { availability, selectedServices } from "./availability";
import {
  bookingSchema,
  customerSchema,
  serviceSchema,
  settingsSchema,
} from "./schemas";
import { audit, fail, hash, id, secret } from "./security";
import { addDay, dayKey } from "./time";
import { teamCapacity as capacity } from "./capacity";
import type { Row, Appointment } from "./types";
const cents = z.number().int().min(1).max(100000000);
export async function customer(tx: Query, input: unknown) {
  const c = customerSchema.parse(input);
  const r = await tx.query(
    "INSERT INTO customers(id,name,phone,email,notes,communication) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(phone) DO UPDATE SET phone=EXCLUDED.phone RETURNING *",
    [id(), c.name, c.phone, c.email || null, c.notes, c.communication],
  );
  return r.rows[0];
}
export async function appointments(tx: Query, customerId?: string) {
  const rows = (
    await tx.query<Appointment>(
      `SELECT a.*,c.name AS customer_name,c.phone,(SELECT name FROM professionals WHERE id=a.professional_id) AS professional_name, COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.appointment_id=a.id),0)::int-COALESCE((SELECT SUM(r.amount) FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE p.appointment_id=a.id),0)::int+COALESCE((SELECT SUM(pr.amount) FROM package_redemptions pr WHERE pr.appointment_id=a.id),0)::int AS paid FROM appointments a JOIN customers c ON c.id=a.customer_id ${customerId ? "WHERE a.customer_id=$1" : ""} ORDER BY a.start_at`,
      customerId ? [customerId] : [],
    )
  ).rows;
  const items = (
    await tx.query(
      "SELECT * FROM appointment_services WHERE appointment_id=ANY($1::text[])",
      [rows.map((a) => a.id)],
    )
  ).rows;
  return rows.map((a) => ({
    ...a,
    customer_name:
      (a as unknown as Row).booking_contact?.name || a.customer_name,
    phone: (a as unknown as Row).booking_contact?.phone || a.phone,
    services: items.filter((s) => s.appointment_id === a.id),
  }));
}
export async function book(
  input: unknown,
  actor = "visitor",
  db?: Database,
  clientAccountId?: string,
) {
  return locked(db || (await database()), (tx) =>
    bookInTransaction(tx, input, actor, clientAccountId),
  );
}
export async function bookInTransaction(
  tx: Query,
  input: unknown,
  actor = "visitor",
  clientAccountId?: string,
) {
  const b = bookingSchema.parse(input);
  const fingerprint = hash(
    JSON.stringify(b) + (clientAccountId ? `|client:${clientAccountId}` : ""),
  );
  const existing = (
    await tx.query("SELECT * FROM idempotency WHERE key=$1", [b.key])
  ).rows[0];
  if (existing) {
    if (existing.fingerprint !== fingerprint)
      fail("Esta requisição já foi utilizada com outros dados.", 409);
    return existing.response;
  }
  if (
    clientAccountId &&
    !(
      await tx.query(
        "SELECT id FROM client_accounts WHERE id=$1 AND deleted_at IS NULL",
        [clientAccountId],
      )
    ).rows.length
  )
    fail("Entre novamente na sua conta.", 401);
  const s = await settings(tx);
  const start = new Date(b.start).toISOString();
  const services = await selectedServices(tx, b.serviceIds);
  const slots = await availability(
    tx,
    dayKey(start, s.timezone),
    b.serviceIds,
    undefined,
    new Date(),
    b.professionalId,
  );
  if (!slots.includes(start))
    fail(
      "Este horário acabou de ser reservado ou não está disponível. Escolha outro.",
      409,
    );
  const c = await customer(tx, b),
    aid = id(),
    token = secret();
  const duration = services.reduce((a, v) => a + v.duration, 0),
    prep = services.reduce((a, v) => a + v.preparation, 0),
    total = services.reduce((a, v) => a + v.price, 0);
  const end = new Date(
      new Date(start).getTime() + duration * 60000,
    ).toISOString(),
    until = new Date(new Date(end).getTime() + prep * 60000).toISOString();
  const status = s.requireConfirmation ? "pending" : "confirmed";
  await tx.query(
    "INSERT INTO appointments(id,professional_id,customer_id,start_at,end_at,occupied_until,status,total,source,token_hash,token_expires) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
    [
      aid,
      b.professionalId,
      c.id,
      start,
      end,
      until,
      status,
      total,
      actor === "visitor" ? "public" : b.source,
      hash(token),
      new Date(new Date(start).getTime() + 30 * 86400000).toISOString(),
    ],
  );
  await tx.query("UPDATE appointments SET client_account_id=$1 WHERE id=$2", [
    clientAccountId || null,
    aid,
  ]);
  await tx.query("UPDATE appointments SET booking_contact=$1 WHERE id=$2", [
    JSON.stringify({
      name: b.name,
      phone: b.phone,
      email: b.email || "",
      communication: b.communication,
    }),
    aid,
  ]);
  for (const v of services)
    await tx.query(
      "INSERT INTO appointment_services(id,appointment_id,service_id,name,price,duration,preparation,category) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [id(), aid, v.id, v.name, v.price, v.duration, v.preparation, v.category],
    );
  await tx.query(
    "INSERT INTO schedule_occupancy(id,professional_id,appointment_id,start_at,end_at) VALUES($1,$2,$3,$4,$5)",
    [id(), b.professionalId, aid, start, until],
  );
  await tx.query(
    "UPDATE appointments SET commission_basis_points=(SELECT commission_basis_points FROM professionals WHERE id=$1) WHERE id=$2",
    [b.professionalId, aid],
  );
  await audit(tx, "booking.created", aid, actor, {
    source: actor === "visitor" ? "public" : b.source,
  });
  await emitNotification(tx, {
    kind: status === "pending" ? "booking_pending" : "booking_created",
    appointmentId: aid,
    payload: {
      customer: b.name,
      services: services.map((v) => v.name),
      start,
      status,
      total,
    },
    dedupeKey: `booking:${aid}`,
  });
  const result = {
    id: aid,
    token,
    status,
    start,
    total,
    duration,
    services: services.map((s) => s.name),
  };
  await tx.query(
    "INSERT INTO idempotency(key,fingerprint,response) VALUES($1,$2,$3)",
    [b.key, fingerprint, JSON.stringify(result)],
  );
  return result;
}
export async function reservation(tx: Query, token: string) {
  if (token.length < 32 || token.length > 100)
    fail("Link inválido ou expirado.", 404);
  const r = (
    await tx.query(
      "SELECT id,customer_id FROM appointments WHERE (token_hash=$1 AND token_expires>now()) OR id IN (SELECT appointment_id FROM reminder_links WHERE token_hash=$1 AND expires_at>now())",
      [hash(token)],
    )
  ).rows[0];
  if (!r) fail("Link inválido ou expirado.", 404);
  const all = await appointments(tx, r.customer_id);
  const own = all.find((a) => a.id === r.id)!;
  const contact = (own as unknown as Row).booking_contact || {};
  const publicAppointment = {
    id: own.id,
    customer_id: own.customer_id,
    start_at: own.start_at,
    end_at: own.end_at,
    status: own.status,
    attendance: own.attendance,
    professional_name: own.professional_name,
    professional_id: own.professional_id,
    total: own.total,
    discount: own.discount,
    paid: own.paid,
    deposit_paid: !!(
      await tx.query(
        "SELECT id FROM deposit_orders WHERE appointment_id=$1 AND status='paid' LIMIT 1",
        [own.id],
      )
    ).rows.length,
    services: own.services,
  };
  return {
    appointment: publicAppointment,
    // A guest phone number is unverified. A link never grants access to other reservations.
    history: [own].map((a) => ({
      id: a.id,
      start_at: a.start_at,
      status: a.status,
      services: a.services,
      total: a.total,
      paid: a.paid,
    })),
    customer: {
      name: contact.name || "Cliente",
      phone: contact.phone || "",
      email: contact.email || "",
      communication: contact.communication || false,
    },
  };
}
export async function changeAppointment(
  tx: Query,
  aid: string,
  action: string,
  payload: Row,
  actor: string,
  visitor = false,
) {
  const a = (await appointments(tx)).find((v) => v.id === aid);
  if (!a) fail("Agendamento não encontrado.", 404);
  const s = await settings(tx);
  if (visitor) {
    if (action === "confirm" && new Date(a.start_at).getTime() <= Date.now())
      fail("Este horário já passou. Entre em contato com a barbearia.");
    if (!["cancel", "reschedule", "profile", "confirm"].includes(action))
      fail("Acesso não permitido.", 403);
    if (
      !["profile", "confirm"].includes(action) &&
      new Date(a.start_at).getTime() - Date.now() <
        s.cancellationHours * 3600000
    )
      fail(
        `Alterações exigem antecedência de ${s.cancellationHours} horas. Entre em contato com a barbearia.`,
      );
  }
  if (action === "profile") {
    const c = customerSchema.parse(payload);
    if (visitor) {
      await tx.query("UPDATE appointments SET booking_contact=$1 WHERE id=$2", [
        JSON.stringify({
          name: c.name,
          phone: c.phone,
          email: c.email || "",
          communication: c.communication,
        }),
        aid,
      ]);
    } else {
      if (
        c.phone !== a.phone &&
        (
          await tx.query("SELECT id FROM customers WHERE phone=$1 AND id<>$2", [
            c.phone,
            a.customer_id,
          ])
        ).rows.length
      )
        fail("Este telefone já está vinculado a outro cliente.");
      await tx.query(
        "UPDATE customers SET name=$1,phone=$2,email=$3,communication=$4 WHERE id=$5",
        [c.name, c.phone, c.email || null, c.communication, a.customer_id],
      );
    }
  } else if (action === "notes") {
    await tx.query("UPDATE appointments SET notes=$1 WHERE id=$2", [
      z.string().max(1000).parse(payload.notes),
      aid,
    ]);
  } else if (action === "reschedule") {
    if (
      !["pending", "confirmed"].includes(a.status) ||
      a.attendance !== "not_started"
    )
      fail("Este atendimento não pode ser remarcado.");
    const start = z.iso.datetime({ offset: true }).parse(payload.start);
    if (new Date(start).getTime() === new Date(a.start_at).getTime())
      return { ok: true };
    const date = dayKey(start, s.timezone);
    const ids = a.services.map(
      (v) => (v as unknown as Row).service_id as string,
    );
    // Preserve contracted duration and price; availability below evaluates stored snapshots.
    const duration = a.services.reduce((n, v) => n + v.duration, 0),
      prep = a.services.reduce((n, v) => n + v.preparation, 0);
    const active = await selectedServices(tx, ids);
    const current = active.reduce((n, v) => n + v.duration + v.preparation, 0);
    if (current !== duration + prep)
      fail(
        "A duração deste serviço foi alterada. Cancele e crie uma nova reserva para revisar as condições.",
      );
    if (
      !(await availability(tx, date, ids, aid)).includes(
        new Date(start).toISOString(),
      )
    )
      fail("O novo horário não está disponível.", 409);
    const end = new Date(
        new Date(start).getTime() + duration * 60000,
      ).toISOString(),
      until = new Date(new Date(end).getTime() + prep * 60000).toISOString();
    await tx.query(
      "UPDATE appointments SET start_at=$1,end_at=$2,occupied_until=$3 WHERE id=$4",
      [start, end, until, aid],
    );
    await tx.query(
      "UPDATE schedule_occupancy SET start_at=$1,end_at=$2 WHERE appointment_id=$3",
      [start, until, aid],
    );
  } else {
    const transitions: Record<
      string,
      { from: string[]; status: string; attendance?: string }
    > = {
      confirm: { from: ["pending"], status: "confirmed" },
      start: {
        from: ["confirmed"],
        status: "confirmed",
        attendance: "in_progress",
      },
      complete: {
        from: ["confirmed"],
        status: "completed",
        attendance: "finished",
      },
      cancel: { from: ["pending", "confirmed"], status: "cancelled" },
      no_show: { from: ["pending", "confirmed"], status: "no_show" },
    };
    const t = transitions[action];
    if (!t || !t.from.includes(a.status))
      fail("Esta ação não é permitida no estado atual.");
    if (action === "start" && a.attendance !== "not_started")
      fail("O atendimento já foi iniciado.");
    if (action === "complete" && a.attendance !== "in_progress")
      fail("Inicie o atendimento antes de concluir.");
    await tx.query(
      "UPDATE appointments SET status=$1,attendance=$2 WHERE id=$3",
      [t.status, t.attendance || a.attendance, aid],
    );
    if (["cancel", "no_show"].includes(action)) {
      await tx.query("DELETE FROM schedule_occupancy WHERE appointment_id=$1", [
        aid,
      ]);
      if (action === "no_show" && new Date(a.start_at).getTime() > Date.now())
        await emitNotification(tx, {
          kind: "slot_released",
          appointmentId: aid,
          payload: {
            customer: a.customer_name,
            services: a.services.map((v) => v.name),
            start: a.start_at,
          },
          dedupeKey: `released:${aid}`,
        });
    }
    if (
      action === "complete" &&
      s.loyaltyVisits > 0 &&
      a.services.some((v) => v.category === "Corte")
    )
      await tx.query(
        "INSERT INTO loyalty_transactions(id,customer_id,appointment_id,kind) VALUES($1,$2,$3,'visit') ON CONFLICT(appointment_id) DO NOTHING",
        [id(), a.customer_id, aid],
      );
  }
  if (["reschedule", "cancel"].includes(action))
    await emitNotification(tx, {
      kind: action === "cancel" ? "booking_cancelled" : "booking_rescheduled",
      appointmentId: aid,
      payload: {
        customer: a.customer_name,
        services: a.services.map((v) => v.name),
        start:
          action === "reschedule"
            ? new Date(payload.start).toISOString()
            : a.start_at,
        previousStart: action === "reschedule" ? a.start_at : undefined,
        slotFreed:
          action === "cancel" && new Date(a.start_at).getTime() > Date.now(),
      },
    });
  await audit(tx, `booking.${action}`, aid, actor);
  return { ok: true };
}
export async function snapshotRevision(tx: Query) {
  const row = (
    await tx.query(
      "SELECT id,created_at::text AS created_at FROM audit_logs ORDER BY created_at DESC,id DESC LIMIT 1",
    )
  ).rows[0];
  return `${row?.id || "empty"}:${row?.created_at || ""}:${dayKey(new Date(), (await settings(tx)).timezone)}`;
}
export async function snapshot(db?: Database, userId?: string) {
  const d = db || (await database());
  return d.transaction(async (tx) => ({
    revision: await snapshotRevision(tx),
    demo: isDemo(),
    capacity: await capacity(
      tx,
      dayKey(new Date(), (await settings(tx)).timezone),
    ),
    today: dayKey(new Date(), (await settings(tx)).timezone),
    settings: await settings(tx),
    professionals: (
      await tx.query(
        "SELECT id,name,specialty,active FROM professionals ORDER BY id='ph' DESC,name",
      )
    ).rows,
    weeklyHours: (await tx.query("SELECT * FROM weekly_hours")).rows,
    services: (await tx.query("SELECT * FROM services ORDER BY name")).rows,
    appointments: await appointments(tx),
    customers: (await tx.query("SELECT * FROM customers ORDER BY name")).rows,
    payments: (
      await tx.query(
        "SELECT p.*,u.name AS recorded_by,COALESCE(a.customer_id,pp.customer_id) AS customer_id,c.name AS customer_name,pp.name AS package_name,COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.payment_id=p.id),0)::int AS refunded FROM payments p LEFT JOIN appointments a ON a.id=p.appointment_id LEFT JOIN package_purchases pp ON pp.id=p.package_purchase_id JOIN customers c ON c.id=COALESCE(a.customer_id,pp.customer_id) JOIN users u ON u.id=p.user_id ORDER BY received_at DESC",
      )
    ).rows,
    refunds: (
      await tx.query(
        "SELECT r.*,u.name AS recorded_by FROM refunds r JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC",
      )
    ).rows,
    expenses: (
      await tx.query(
        "SELECT e.*,u.name AS recorded_by FROM expenses e JOIN users u ON u.id=e.user_id ORDER BY e.date DESC",
      )
    ).rows,
    blocks: (await tx.query("SELECT * FROM blocks ORDER BY start_at")).rows,
    cash: (await tx.query("SELECT * FROM cash_sessions ORDER BY date DESC"))
      .rows,
    notifications: (
      await tx.query(
        "SELECT n.*,r.read_at IS NOT NULL AS read FROM notifications n JOIN notification_recipients r ON r.notification_id=n.id WHERE r.user_id=$1 AND r.archived_at IS NULL ORDER BY n.created_at DESC,n.id DESC LIMIT 20",
        [userId || ""],
      )
    ).rows,
    waitlist: (
      await tx.query(
        "SELECT w.*,s.name AS service_name FROM waitlist w JOIN services s ON s.id=w.service_id ORDER BY w.created_at",
      )
    ).rows,
    audit: (
      await tx.query(
        "SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200",
      )
    ).rows,
    loyalty: (await tx.query("SELECT * FROM loyalty_transactions")).rows,
    gallery: (
      await tx.query("SELECT * FROM gallery_images ORDER BY created_at DESC")
    ).rows,
    adjustments: (
      await tx.query("SELECT * FROM cash_adjustments ORDER BY created_at DESC")
    ).rows,
  }));
}
export async function adminAction(
  action: string,
  p: Row,
  userId: string,
  db?: Database,
) {
  const d = db || (await database());
  if (action.startsWith("growth.")) {
    const { growthAction } = await import("./growth");
    return growthAction(action.slice(7), p, userId, d);
  }
  if (action === "notification")
    return notificationAction(
      userId,
      { operation: "read", id: p.id, revision: p.revision || 1 },
      d,
    );
  return locked(d, async (tx) => {
    if (action === "customer") {
      const c = await customer(tx, p);
      await audit(tx, "customer.created", c.id, userId);
      return c;
    }
    if (action === "customer.update") {
      const c = customerSchema.parse(p),
        cid = z.string().parse(p.id);
      await tx.query(
        "UPDATE customers SET name=$1,phone=$2,email=$3,notes=$4,communication=$5 WHERE id=$6",
        [c.name, c.phone, c.email || null, c.notes, c.communication, cid],
      );
      await audit(tx, "customer.updated", cid, userId);
      return { ok: true };
    }
    if (action === "customer.anonymize") {
      const cid = z.string().parse(p.id);
      if (z.string().parse(p.confirmation) !== "ANONIMIZAR")
        fail("Confirmação inválida.");
      if (
        (
          await tx.query(
            "SELECT id FROM appointments WHERE customer_id=$1 AND status IN ('pending','confirmed')",
            [cid],
          )
        ).rows.length
      )
        fail("Resolva as reservas abertas antes de anonimizar este cliente.");
      await tx.query(
        "UPDATE customers SET name='Cliente anonimizado',phone=$1,email=NULL,notes='',communication=false WHERE id=$2",
        ["removed-" + id(), cid],
      );
      await tx.query(
        "UPDATE appointments SET token_expires=now(),notes=$1,booking_contact='{}' WHERE customer_id=$2",
        ["", cid],
      );
      await tx.query(
        "UPDATE notifications SET payload=jsonb_set(payload,'{customer}','\"Cliente anonimizado\"'::jsonb),detail='' WHERE appointment_id IN (SELECT id FROM appointments WHERE customer_id=$1)",
        [cid],
      );
      await tx.query(
        "UPDATE notification_events SET payload=jsonb_set(payload,'{customer}','\"Cliente anonimizado\"'::jsonb),detail='' WHERE notification_id IN (SELECT n.id FROM notifications n JOIN appointments a ON a.id=n.appointment_id WHERE a.customer_id=$1)",
        [cid],
      );
      await tx.query("DELETE FROM customer_preferences WHERE customer_id=$1", [
        cid,
      ]);
      await tx.query("DELETE FROM contact_history WHERE customer_id=$1", [cid]);
      await tx.query(
        "DELETE FROM reminder_links WHERE appointment_id IN (SELECT id FROM appointments WHERE customer_id=$1)",
        [cid],
      );
      await tx.query(
        "UPDATE outbound_messages SET destination='',body='',payload='{}',status=CASE WHEN status IN ('queued','failed') THEN 'cancelled' ELSE status END WHERE appointment_id IN (SELECT id FROM appointments WHERE customer_id=$1)",
        [cid],
      );
      await audit(tx, "customer.anonymized", cid, userId);
      return { ok: true };
    }
    if (action === "token.rotate") {
      const aid = z.string().parse(p.id),
        token = secret();
      const r = await tx.query(
        "UPDATE appointments SET token_hash=$1,token_expires=GREATEST(start_at,now())+interval '30 days' WHERE id=$2 RETURNING id",
        [hash(token), aid],
      );
      if (!r.rows.length) fail("Reserva não encontrada.", 404);
      await tx.query("DELETE FROM reminder_links WHERE appointment_id=$1", [
        aid,
      ]);
      await audit(tx, "reservation.link_rotated", aid, userId);
      return { token };
    }
    if (action === "discount") {
      const v = z
        .object({
          id: z.string(),
          discount: z.number().int().min(0),
          reason: z.string().min(3).max(300),
        })
        .parse(p);
      const a = (await appointments(tx)).find((a) => a.id === v.id);
      if (!a || ["cancelled", "no_show"].includes(a.status))
        fail("Reserva inválida.");
      if (v.discount > a.total || a.total - v.discount < a.paid)
        fail(
          "O desconto excede o saldo disponível. Estorne o excedente antes de alterar.",
        );
      await tx.query("UPDATE appointments SET discount=$1 WHERE id=$2", [
        v.discount,
        v.id,
      ]);
      await audit(tx, "booking.discounted", v.id, userId, {
        before: a.discount,
        discount: v.discount,
        reason: v.reason,
      });
      return { ok: true };
    }
    if (action === "cash.adjust") {
      const v = z
        .object({
          id: z.string(),
          amount: z
            .number()
            .int()
            .min(-100000000)
            .max(100000000)
            .refine((n) => n !== 0),
          reason: z.string().min(3).max(300),
        })
        .parse(p);
      await tx.query(
        "INSERT INTO cash_adjustments(id,cash_session_id,amount,reason,user_id) VALUES($1,$2,$3,$4,$5)",
        [id(), v.id, v.amount, v.reason, userId],
      );
      await audit(tx, "cash.adjusted", v.id, userId, {
        amount: v.amount,
        reason: v.reason,
      });
      return { ok: true };
    }
    if (action === "gallery.delete") {
      const gid = z.string().parse(p.id);
      await tx.query("DELETE FROM gallery_images WHERE id=$1", [gid]);
      await audit(tx, "gallery.deleted", gid, userId);
      return { ok: true };
    }
    if (action.startsWith("appointment."))
      return changeAppointment(
        tx,
        z.string().parse(p.id),
        action.split(".")[1],
        p,
        userId,
      );
    if (action === "service") {
      const v = serviceSchema.parse(p),
        sid = v.id || id();
      await tx.query(
        "INSERT INTO services(id,name,description,price,duration,preparation,active,category) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET name=$2,description=$3,price=$4,duration=$5,preparation=$6,active=$7,category=$8",
        [
          sid,
          v.name,
          v.description,
          v.price,
          v.duration,
          v.preparation,
          v.active,
          v.category,
        ],
      );
      await audit(tx, "service.saved", sid, userId, {
        price: v.price,
        duration: v.duration,
      });
    } else if (action === "settings") {
      const v = settingsSchema.parse(p);
      await tx.query("UPDATE settings SET value=$1 WHERE id=1", [
        JSON.stringify({ ...(await settings(tx)), ...v }),
      ]);
      await audit(tx, "settings.saved", "1", userId);
    } else if (action === "block") {
      const v = z
        .object({
          start: z.iso.datetime({ offset: true }),
          end: z.iso.datetime({ offset: true }),
          reason: z.string().min(2).max(200),
        })
        .parse(p);
      if (new Date(v.end) <= new Date(v.start))
        fail("O fim deve ser posterior ao início.");
      const bid = id();
      const professionalId = z
        .string()
        .min(1)
        .max(100)
        .parse(p.professionalId || "ph");
      await tx.query(
        "INSERT INTO blocks(id,professional_id,start_at,end_at,reason) VALUES($1,$2,$3,$4,$5)",
        [bid, professionalId, v.start, v.end, v.reason],
      );
      await tx.query(
        "INSERT INTO schedule_occupancy(id,professional_id,block_id,start_at,end_at) VALUES($1,$2,$3,$4,$5)",
        [id(), professionalId, bid, v.start, v.end],
      );
      await audit(tx, "block.created", bid, userId);
    } else if (action === "unblock") {
      const bid = z.string().parse(p.id);
      await tx.query("DELETE FROM schedule_occupancy WHERE block_id=$1", [bid]);
      await tx.query("DELETE FROM blocks WHERE id=$1", [bid]);
      await audit(tx, "block.deleted", bid, userId);
    } else if (action === "payment" || action === "payment.split") {
      const method = z.enum(["pix", "cash", "debit", "credit", "other"]);
      const v =
        action === "payment"
          ? z
              .object({
                id: z.string(),
                amount: cents,
                method,
                key: z.string().min(16),
              })
              .parse(p)
          : z
              .object({
                id: z.string(),
                parts: z
                  .array(z.object({ amount: cents, method }))
                  .min(2)
                  .max(5),
                key: z.string().min(16).max(100),
              })
              .parse(p);
      const parts =
        "parts" in v ? v.parts : [{ amount: v.amount, method: v.method }];
      const old = (
        await tx.query(
          "SELECT * FROM payments WHERE idempotency_key=$1 OR starts_with(idempotency_key,$1 || ':part:')",
          [v.key],
        )
      ).rows;
      const partKey = (i: number) => (i === 0 ? v.key : v.key + ":part:" + i);
      if (old.length) {
        if (
          old.length !== parts.length ||
          parts.some(
            (part, i) =>
              !old.some(
                (row) =>
                  row.idempotency_key === partKey(i) &&
                  row.appointment_id === v.id &&
                  row.amount === part.amount &&
                  row.method === part.method,
              ),
          )
        )
          fail("Requisição já utilizada.", 409);
        return { ok: true };
      }
      const a = (await appointments(tx)).find((a) => a.id === v.id);
      if (!a || ["cancelled", "no_show"].includes(a.status))
        fail("Reserva inválida para pagamento.");
      const total = parts.reduce((sum, part) => sum + part.amount, 0);
      if (total > a.total - a.discount - a.paid)
        fail("O valor excede o saldo pendente.");
      await openFinancialDay(
        tx,
        dayKey(new Date(), (await settings(tx)).timezone),
      );
      for (const [i, part] of parts.entries()) {
        const pid = id();
        await tx.query(
          "INSERT INTO payments(id,appointment_id,amount,method,user_id,idempotency_key) VALUES($1,$2,$3,$4,$5,$6)",
          [pid, v.id, part.amount, part.method, userId, partKey(i)],
        );
        await audit(tx, "payment.recorded", pid, userId, {
          amount: part.amount,
          method: part.method,
          manual: true,
          ...(parts.length > 1 ? { group: v.key } : {}),
        });
      }
    } else if (action === "refund") {
      const v = z
        .object({
          id: z.string(),
          amount: cents,
          reason: z.string().min(3).max(300),
          key: z.string().min(16),
        })
        .parse(p);
      const old = (
        await tx.query("SELECT * FROM refunds WHERE idempotency_key=$1", [
          v.key,
        ])
      ).rows[0];
      if (old) {
        if (
          old.payment_id !== v.id ||
          old.amount !== v.amount ||
          old.reason !== v.reason
        )
          fail("Requisição já utilizada.", 409);
        return { ok: true };
      }
      const pay = (
        await tx.query(
          "SELECT p.*,COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.payment_id=p.id),0)::int AS refunded FROM payments p WHERE p.id=$1",
          [v.id],
        )
      ).rows[0];
      if (pay?.package_purchase_id)
        fail(
          "Revogue o pacote na área de pacotes antes de registrar a devolução.",
        );
      if (!pay || v.amount > pay.amount - pay.refunded)
        fail("O estorno excede o valor disponível.");
      await openFinancialDay(
        tx,
        dayKey(new Date(), (await settings(tx)).timezone),
      );
      const rid = id();
      await tx.query(
        "INSERT INTO refunds(id,payment_id,amount,reason,user_id,idempotency_key) VALUES($1,$2,$3,$4,$5,$6)",
        [rid, v.id, v.amount, v.reason, userId, v.key],
      );
      await audit(tx, "payment.refunded", rid, userId, {
        amount: v.amount,
        reason: v.reason,
      });
    } else if (action === "expense") {
      const v = z
        .object({
          description: z.string().min(2).max(200),
          category: z.string().min(1).max(60),
          amount: cents,
          date: z.iso.date(),
          method: z.enum(["pix", "cash", "debit", "credit", "other"]),
          notes: z.string().max(1000).default(""),
        })
        .parse(p);
      await openFinancialDay(tx, v.date);
      const eid = id();
      await tx.query(
        "INSERT INTO expenses(id,description,category,amount,date,method,notes,user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          eid,
          v.description,
          v.category,
          v.amount,
          v.date,
          v.method,
          v.notes,
          userId,
        ],
      );
      await audit(tx, "expense.created", eid, userId, { amount: v.amount });
    } else if (action === "cash") {
      const v = z
        .object({
          date: z.iso.date(),
          opening: z.number().int().min(0),
          withdrawals: z.number().int().min(0),
          counted: z.number().int().min(0),
          notes: z.string().max(1000).default(""),
        })
        .parse(p);
      if (v.date > dayKey()) fail("Não é possível fechar um dia futuro.");
      await openFinancialDay(tx, v.date);
      const sum = await cashSummary(tx, v.date);
      const expected =
        v.opening +
        sum.cashIn -
        sum.cashRefunds -
        sum.cashExpenses -
        v.withdrawals;
      const diff = v.counted - expected;
      if (diff !== 0 && v.notes.trim().length < 3)
        fail("Justifique a diferença no caixa.");
      const cid = id();
      await tx.query(
        "INSERT INTO cash_sessions(id,date,opening,withdrawals,expected,counted,difference,notes,summary,user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [
          cid,
          v.date,
          v.opening,
          v.withdrawals,
          expected,
          v.counted,
          diff,
          v.notes,
          JSON.stringify(sum),
          userId,
        ],
      );
      await audit(tx, "cash.closed", cid, userId, { difference: diff });
    } else if (action === "waitlist.resolve") {
      await tx.query("UPDATE waitlist SET status='contacted' WHERE id=$1", [
        z.string().parse(p.id),
      ]);
      await audit(tx, "waitlist.contacted", p.id, userId);
    } else if (action === "loyalty.redeem") {
      const cid = z.string().parse(p.id),
        s = await settings(tx);
      if (!s.loyaltyVisits) fail("Fidelidade desativada.");
      const rows = (
        await tx.query(
          "SELECT kind FROM loyalty_transactions WHERE customer_id=$1",
          [cid],
        )
      ).rows;
      const visits = rows.filter((r) => r.kind === "visit").length,
        used = rows.filter((r) => r.kind === "redemption").length;
      if (visits - s.loyaltyVisits * used < s.loyaltyVisits)
        fail("O cliente ainda não tem visitas suficientes.");
      await tx.query(
        "INSERT INTO loyalty_transactions(id,customer_id,kind,benefit) VALUES($1,$2,'redemption',$3)",
        [id(), cid, s.loyaltyBenefit],
      );
      await audit(tx, "loyalty.redeemed", cid, userId);
    } else fail("Ação desconhecida.", 404);
    return { ok: true };
  });
}
export async function openFinancialDay(tx: Query, date: string) {
  if (
    (await tx.query("SELECT id FROM cash_sessions WHERE date=$1", [date])).rows
      .length
  )
    fail(
      "O caixa desse dia já está fechado. Novas movimentações devem ser registradas em um dia aberto.",
    );
}
export async function cashSummary(tx: Query, date: string) {
  const s = await settings(tx);
  const p = (
    await tx.query(
      "SELECT * FROM payments WHERE (received_at AT TIME ZONE $1)::date=$2",
      [s.timezone, date],
    )
  ).rows;
  const r = (
    await tx.query(
      "SELECT r.*,p.method FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE (r.created_at AT TIME ZONE $1)::date=$2",
      [s.timezone, date],
    )
  ).rows;
  const e = (await tx.query("SELECT * FROM expenses WHERE date=$1", [date]))
    .rows;
  return {
    received: p.reduce((a, v) => a + v.amount, 0),
    refunds: r.reduce((a, v) => a + v.amount, 0),
    expenses: e.reduce((a, v) => a + v.amount, 0),
    cashIn: p
      .filter((v) => v.method === "cash")
      .reduce((a, v) => a + v.amount, 0),
    cashRefunds: r
      .filter((v) => v.method === "cash")
      .reduce((a, v) => a + v.amount, 0),
    cashExpenses: e
      .filter((v) => v.method === "cash")
      .reduce((a, v) => a + v.amount, 0),
    methods: Object.fromEntries(
      ["pix", "cash", "debit", "credit", "other"].map((m) => [
        m,
        p.filter((v) => v.method === m).reduce((a, v) => a + v.amount, 0),
      ]),
    ),
  };
}
export async function joinWaitlist(input: unknown, providedDb?: Database) {
  const v = z
    .object({
      name: z.string().min(2).max(100),
      phone: customerSchema.shape.phone,
      serviceId: z.string(),
      date: z.iso.date(),
      startMinute: z.number().int().min(0).max(1439),
      endMinute: z.number().int().min(1).max(1440),
      consent: z.literal(true),
    })
    .parse(input);
  if (v.endMinute <= v.startMinute || v.date < dayKey())
    fail("Revise o período desejado.");
  const db = providedDb || (await database());
  await selectedServices(db, [v.serviceId]);
  await db.query(
    "INSERT INTO waitlist(id,name,phone,service_id,date,start_minute,end_minute,consent) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [
      id(),
      v.name,
      v.phone,
      v.serviceId,
      v.date,
      v.startMinute,
      v.endMinute,
      true,
    ],
  );
  return { ok: true };
}
