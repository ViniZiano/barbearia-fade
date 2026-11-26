import { z } from "zod";
import { database, locked, settings, type Query, type Database } from "./db";
import { id, fail } from "./security";
import { notificationTitles } from "./notification-model";
import type { Row } from "./types";
export async function emitNotification(
  tx: Query,
  input: {
    kind: string;
    appointmentId?: string;
    payload?: Row;
    title?: string;
    detail?: string;
    dedupeKey?: string;
    recipient?: string;
  },
) {
  const payload = input.payload || {},
    title =
      input.title || notificationTitles[input.kind] || "Atualização da agenda",
    detail = input.detail || "";
  let notificationId = "";
  if (input.kind === "booking_rescheduled" && input.appointmentId) {
    const previous = (
      await tx.query(
        "SELECT id,kind,created_at FROM notifications WHERE appointment_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1",
        [input.appointmentId],
      )
    ).rows[0];
    if (
      previous?.kind === input.kind &&
      Date.now() - new Date(previous.created_at).getTime() < 30 * 60000
    ) {
      notificationId = previous.id;
      await tx.query(
        "UPDATE notifications SET title=$1,detail=$2,payload=$3,event_count=event_count+1,created_at=clock_timestamp() WHERE id=$4",
        [title, detail, JSON.stringify(payload), notificationId],
      );
      await tx.query(
        "UPDATE notification_recipients SET read_at=NULL,archived_at=NULL WHERE notification_id=$1",
        [notificationId],
      );
    }
  }
  if (!notificationId) {
    const inserted = await tx.query(
      "INSERT INTO notifications(id,title,detail,appointment_id,kind,payload,dedupe_key,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,clock_timestamp()) ON CONFLICT(dedupe_key) DO NOTHING RETURNING id",
      [
        id(),
        title,
        detail,
        input.appointmentId || null,
        input.kind,
        JSON.stringify(payload),
        input.dedupeKey || null,
      ],
    );
    if (!inserted.rows.length) return;
    notificationId = inserted.rows[0].id;
  }
  await tx.query(
    "INSERT INTO notification_recipients(notification_id,user_id) SELECT $1,id FROM users WHERE role='admin' AND ($2::text IS NULL OR id=$2) ON CONFLICT DO NOTHING",
    [notificationId, input.recipient || null],
  );
  await tx.query(
    "INSERT INTO notification_events(id,notification_id,kind,detail,payload,created_at) VALUES($1,$2,$3,$4,$5,clock_timestamp())",
    [id(), notificationId, input.kind, detail, JSON.stringify(payload)],
  );
  return notificationId;
}
export async function requireNotificationUser(tx: Query, userId: string) {
  if (
    !(
      await tx.query("SELECT id FROM users WHERE id=$1 AND role='admin'", [
        userId,
      ])
    ).rows.length
  )
    fail("Acesso restrito ao administrador.", 403);
}
// Only connected, authenticated clients trigger this reconciliation. No push transport is implied.
async function reconcile(tx: Query, userId: string) {
  const prefs = (
    await tx.query(
      "SELECT upcoming_minutes FROM notification_preferences WHERE user_id=$1",
      [userId],
    )
  ).rows[0];
  const minutes = prefs?.upcoming_minutes || 0;
  await tx.query(
    `UPDATE notification_recipients r SET archived_at=now(),read_at=COALESCE(read_at,now()) FROM notifications n LEFT JOIN appointments a ON a.id=n.appointment_id WHERE r.notification_id=n.id AND r.user_id=$1 AND r.archived_at IS NULL AND ((n.kind='upcoming' AND ($2::int=0 OR a.status<>'confirmed' OR a.attendance<>'not_started' OR a.start_at<=now() OR a.start_at<>(n.payload->>'start')::timestamptz OR a.start_at>now()+($2::int*interval '1 minute'))) OR (n.kind='payment_pending' AND (a.status<>'completed' OR a.total-a.discount <= COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.appointment_id=a.id),0)-COALESCE((SELECT SUM(f.amount) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.appointment_id=a.id),0))))`,
    [userId, minutes],
  );
  const due = (
    await tx.query(
      `SELECT a.id,a.start_at,a.booking_contact,c.name,COALESCE((SELECT jsonb_agg(s.name ORDER BY s.name) FROM appointment_services s WHERE s.appointment_id=a.id),'[]') AS services,
 (SELECT COUNT(*) FROM payments p WHERE p.appointment_id=a.id)+(SELECT COUNT(*) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.appointment_id=a.id) AS ledger_revision, CASE WHEN a.status='completed' THEN 'payment_pending' ELSE 'upcoming' END AS kind
 FROM appointments a JOIN customers c ON c.id=a.customer_id
 WHERE ($1::int>0 AND a.status='confirmed' AND a.attendance='not_started' AND a.start_at>now() AND a.start_at<=now()+($1::int*interval '1 minute'))
 OR (a.status='completed' AND a.total-a.discount>COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.appointment_id=a.id),0)-COALESCE((SELECT SUM(f.amount) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.appointment_id=a.id),0) AND EXISTS(SELECT 1 FROM audit_logs l WHERE l.entity_id=a.id AND l.action='booking.complete' AND l.created_at<=now()-interval '30 minutes'))`,
      [minutes],
    )
  ).rows;
  if (!due.length) return;
  const known = (
    await tx.query(
      "SELECT n.dedupe_key,n.appointment_id,n.kind,r.archived_at FROM notifications n JOIN notification_recipients r ON r.notification_id=n.id WHERE r.user_id=$1 AND n.appointment_id=ANY($2::text[])",
      [userId, due.map((a) => a.id)],
    )
  ).rows;
  const keys = new Set(known.map((n) => n.dedupe_key));
  const activePayments = new Set(
    known
      .filter((n) => n.kind === "payment_pending" && !n.archived_at)
      .map((n) => n.appointment_id),
  );
  for (const a of due) {
    const dedupeKey = `${a.kind}:${userId}:${a.id}:${a.kind === "upcoming" ? new Date(a.start_at).toISOString() : `balance-${a.ledger_revision}`}`;
    if (
      keys.has(dedupeKey) ||
      (a.kind === "payment_pending" && activePayments.has(a.id))
    )
      continue;
    await emitNotification(tx, {
      kind: a.kind,
      appointmentId: a.id,
      recipient: userId,
      dedupeKey,
      payload: {
        customer: a.booking_contact?.name || a.name,
        services: a.services,
        start: new Date(a.start_at).toISOString(),
      },
    });
  }
}
const cursorSchema = z.tuple([
  z.iso.datetime({ offset: true }),
  z.string().min(1).max(100),
]);
export async function notificationPage(
  userId: string,
  input: { cursor?: string; archived?: boolean; limit?: number } = {},
  db?: Database,
) {
  const limit = z
    .number()
    .int()
    .min(1)
    .max(50)
    .parse(input.limit ?? 20);
  let cursor: [string, string] | undefined;
  if (input.cursor) {
    try {
      cursor = cursorSchema.parse(
        JSON.parse(Buffer.from(input.cursor, "base64url").toString()),
      );
    } catch {
      fail("Página de notificações inválida.", 400);
    }
  }
  return locked(db || (await database()), async (tx) => {
    await requireNotificationUser(tx, userId);
    await reconcile(tx, userId);
    const now = (
      await tx.query(
        `SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS value`,
      )
    ).rows[0].value;
    const rows = (
      await tx.query(
        `SELECT n.*,to_char(n.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at,r.read_at IS NOT NULL AS read,r.archived_at,a.status AS appointment_status,a.attendance AS appointment_attendance,
  CASE WHEN a.id IS NULL THEN NULL ELSE a.id END AS related_id,
  CASE WHEN n.payload='{}'::jsonb AND a.id IS NOT NULL THEN jsonb_build_object('customer',COALESCE(a.booking_contact->>'name',c.name),'start',a.start_at,'services',COALESCE((SELECT jsonb_agg(s.name ORDER BY s.name) FROM appointment_services s WHERE s.appointment_id=a.id),'[]')) ELSE n.payload END AS payload
  FROM notifications n JOIN notification_recipients r ON r.notification_id=n.id LEFT JOIN appointments a ON a.id=n.appointment_id LEFT JOIN customers c ON c.id=a.customer_id
  WHERE r.user_id=$1 AND (r.archived_at IS NOT NULL)=$2 AND ($3::timestamptz IS NULL OR (n.created_at,n.id)<($3::timestamptz,$4::text)) ORDER BY n.created_at DESC,n.id DESC LIMIT $5`,
        [
          userId,
          !!input.archived,
          cursor?.[0] || null,
          cursor?.[1] || null,
          limit + 1,
        ],
      )
    ).rows;
    const unread = Number(
      (
        await tx.query(
          "SELECT COUNT(*)::int AS count FROM notification_recipients WHERE user_id=$1 AND read_at IS NULL AND archived_at IS NULL",
          [userId],
        )
      ).rows[0].count,
    );
    const more = rows.length > limit,
      items = rows.slice(0, limit),
      last = items.at(-1);
    const prefs = (
      await tx.query(
        "SELECT upcoming_minutes FROM notification_preferences WHERE user_id=$1",
        [userId],
      )
    ).rows[0];
    return {
      items,
      unread,
      asOf: now,
      nextCursor:
        more && last
          ? Buffer.from(JSON.stringify([last.cursor_at, last.id])).toString(
              "base64url",
            )
          : null,
      upcomingMinutes: prefs?.upcoming_minutes || 0,
      timezone: (await settings(tx)).timezone,
    };
  });
}
export async function notificationAction(
  userId: string,
  input: unknown,
  db?: Database,
) {
  const p = z
    .discriminatedUnion("operation", [
      z.object({
        operation: z.enum(["read", "archive", "restore"]),
        id: z.string().min(1).max(100),
        revision: z.number().int().positive(),
      }),
      z.object({
        operation: z.literal("read_all"),
        before: z.iso.datetime({ offset: true }),
      }),
      z.object({
        operation: z.literal("preferences"),
        upcomingMinutes: z.union([
          z.literal(0),
          z.literal(10),
          z.literal(15),
          z.literal(30),
        ]),
      }),
    ])
    .parse(input);
  return locked(db || (await database()), async (tx) => {
    await requireNotificationUser(tx, userId);
    if (p.operation === "preferences") {
      await tx.query(
        "INSERT INTO notification_preferences(user_id,upcoming_minutes) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET upcoming_minutes=EXCLUDED.upcoming_minutes",
        [userId, p.upcomingMinutes],
      );
      return { ok: true };
    }
    if (p.operation === "read_all") {
      await tx.query(
        "UPDATE notification_recipients r SET read_at=now() FROM notifications n WHERE n.id=r.notification_id AND r.user_id=$1 AND r.archived_at IS NULL AND r.read_at IS NULL AND n.created_at<=$2::timestamptz",
        [userId, p.before],
      );
      return { ok: true };
    }
    const n = (
      await tx.query(
        "SELECT n.*,a.id AS related_id FROM notifications n JOIN notification_recipients r ON r.notification_id=n.id LEFT JOIN appointments a ON a.id=n.appointment_id WHERE n.id=$1 AND r.user_id=$2",
        [p.id, userId],
      )
    ).rows[0];
    if (!n) fail("Notificação não encontrada.", 404);
    if (n.event_count !== p.revision)
      fail("A notificação foi atualizada. Consulte o aviso mais recente.", 409);
    if (p.operation === "read")
      await tx.query(
        "UPDATE notification_recipients SET read_at=COALESCE(read_at,now()) WHERE notification_id=$1 AND user_id=$2",
        [p.id, userId],
      );
    if (p.operation === "archive")
      await tx.query(
        "UPDATE notification_recipients SET archived_at=now(),read_at=COALESCE(read_at,now()) WHERE notification_id=$1 AND user_id=$2",
        [p.id, userId],
      );
    if (p.operation === "restore")
      await tx.query(
        "UPDATE notification_recipients SET archived_at=NULL WHERE notification_id=$1 AND user_id=$2",
        [p.id, userId],
      );
    return { ok: true, appointmentId: n.related_id || null };
  });
}
export async function notificationHistory(
  userId: string,
  notificationId: string,
  db?: Database,
) {
  const d = db || (await database());
  await requireNotificationUser(d, userId);
  if (
    !(
      await d.query(
        "SELECT notification_id FROM notification_recipients WHERE notification_id=$1 AND user_id=$2",
        [notificationId, userId],
      )
    ).rows.length
  )
    fail("Notificação não encontrada.", 404);
  return {
    items: (
      await d.query(
        "SELECT id,kind,detail,payload,created_at FROM notification_events WHERE notification_id=$1 ORDER BY created_at DESC,id DESC",
        [notificationId],
      )
    ).rows,
  };
}
