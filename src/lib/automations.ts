import { database, isDemo, locked, settings, type Database } from "./db";
import { availability } from "./availability";
import { bookInTransaction, reservation } from "./service";
import { audit, fail, hash, id, secret } from "./security";
import { deliverRecovery } from "./password-recovery";
import { clock, dayKey } from "./time";
import type { Row } from "./types";
import { relayConfigured, twilioConfigured } from "./message-config";

function origin() {
  const url = new URL(process.env.APP_URL || "http://127.0.0.1:3000");
  if (!isDemo() && url.protocol !== "https:")
    fail("Configure APP_URL com HTTPS.");
  return url.origin;
}
export async function queueAutomations(db: Database) {
  return locked(db, async (tx) => {
    const config = (
        await tx.query("SELECT * FROM automation_settings WHERE id=1")
      ).rows[0],
      s = await settings(tx);
    await tx.query(
      "UPDATE outbound_messages m SET status='cancelled' WHERE m.status IN ('queued','failed') AND m.appointment_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM appointments a WHERE a.id=m.appointment_id AND a.status IN ('pending','confirmed') AND a.start_at>now())",
    );
    // An interrupted send is held for inspection, never silently sent twice.
    await tx.query(
      "UPDATE outbound_messages SET status='failed',last_error='Envio interrompido. Confira a entrega no provedor antes de tentar novamente.' WHERE status='sending' AND due_at<now()-interval '15 minutes'",
    );
    if (config.reminders) {
      const due = (
        await tx.query(
          `SELECT * FROM appointments WHERE status IN ('pending','confirmed') AND start_at>now() AND start_at<=now()+$1::int*interval '1 hour'`,
          [config.reminder_hours],
        )
      ).rows;
      for (const a of due) {
        const dedupe = `reminder:${a.id}:${new Date(a.start_at).toISOString()}`;
        if (
          (
            await tx.query(
              "SELECT id FROM outbound_messages WHERE dedupe_key=$1",
              [dedupe],
            )
          ).rows.length
        )
          continue;
        const contact = a.booking_contact || {},
          dest = config.channel === "email" ? contact.email : contact.phone;
        if (!dest) continue;
        const token = secret();
        await tx.query(
          "INSERT INTO reminder_links(token_hash,appointment_id,expires_at) VALUES($1,$2,$3)",
          [hash(token), a.id, a.start_at],
        );
        const body = `Olá, ${contact.name || "cliente"}! Seu atendimento na ${s.name} está marcado para ${new Date(a.start_at).toLocaleDateString("pt-BR", { timeZone: s.timezone })}, às ${clock(a.start_at, s.timezone)}. Confirme ou gerencie sua reserva: ${origin()}/reserva/${token}`;
        await tx.query(
          "INSERT INTO outbound_messages(id,dedupe_key,appointment_id,channel,destination,body,payload,due_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()) ON CONFLICT(dedupe_key) DO NOTHING",
          [
            id(),
            dedupe,
            a.id,
            config.channel,
            dest,
            body,
            JSON.stringify({
              "1": String(contact.name || "cliente").split(" ")[0],
              "2": new Date(a.start_at).toLocaleDateString("pt-BR", {
                timeZone: s.timezone,
              }),
              "3": clock(a.start_at, s.timezone),
              "4": `${origin()}/reserva/${token}`,
            }),
          ],
        );
      }
    }
    if (config.waitlist) {
      const waiting = (
        await tx.query(
          "SELECT * FROM waitlist WHERE status='waiting' AND consent=true AND date>=CURRENT_DATE ORDER BY created_at LIMIT 50",
        )
      ).rows;
      const professionals = (
        await tx.query(
          "SELECT id FROM professionals WHERE active=true ORDER BY id",
        )
      ).rows;
      for (const w of waiting) {
        // Waitlist has a verified opt-in phone field, but no email address.
        if (config.channel !== "whatsapp") continue;
        if (
          (
            await tx.query(
              "SELECT id FROM waitlist_offers WHERE waitlist_id=$1 AND expires_at>now()",
              [w.id],
            )
          ).rows.length
        )
          continue;
        for (const p of professionals) {
          const slots = await availability(
            tx,
            String(w.date).slice(0, 10),
            [w.service_id],
            undefined,
            new Date(),
            p.id,
          );
          const start = slots.find((at) => {
            const hh = clock(at, s.timezone),
              m = Number(hh.slice(0, 2)) * 60 + Number(hh.slice(3));
            return m >= w.start_minute && m <= w.end_minute;
          });
          if (!start) continue;
          const token = secret(),
            offer = id();
          const inserted = await tx.query(
            "INSERT INTO waitlist_offers(id,waitlist_id,professional_id,start_at,token_hash,expires_at) VALUES($1,$2,$3,$4,$5,LEAST(now()+interval '30 minutes',$4::timestamptz)) ON CONFLICT(waitlist_id,start_at) DO NOTHING RETURNING id",
            [offer, w.id, p.id, start, hash(token)],
          );
          if (inserted.rows.length)
            await tx.query(
              "INSERT INTO outbound_messages(id,dedupe_key,waitlist_id,channel,destination,body,payload,due_at) VALUES($1,$2,$3,'whatsapp',$4,$5,$6,now()) ON CONFLICT(dedupe_key) DO NOTHING",
              [
                id(),
                `offer:${offer}`,
                w.id,
                w.phone,
                `Olá, ${w.name}! Surgiu uma vaga na ${s.name} às ${clock(start, s.timezone)}, dia ${dayKey(start, s.timezone)}. Consulte e aceite em até 30 minutos: ${origin()}/vaga/${token}. A disponibilidade será conferida ao aceitar.`,
                JSON.stringify({
                  "1": w.name.split(" ")[0],
                  "2": new Date(start).toLocaleDateString("pt-BR", {
                    timeZone: s.timezone,
                  }),
                  "3": clock(start, s.timezone),
                  "4": `${origin()}/vaga/${token}`,
                }),
              ],
            );
          break;
        }
      }
    }
    return {
      queued: (
        await tx.query(
          "SELECT count(*)::int AS count FROM outbound_messages WHERE status='queued'",
        )
      ).rows[0].count,
    };
  });
}
export type MessageSender = (message: Row) => Promise<void>;
export async function sendMessage(message: Row) {
  if (isDemo()) fail("Envios externos desativados na demonstração.");
  if (message.channel === "email") {
    await deliverRecovery({
      to: message.destination,
      subject: "Seu horário · Fade",
      text: message.body,
    });
  } else {
    if (twilioConfigured() && !relayConfigured()) {
      const sid = process.env.TWILIO_ACCOUNT_SID!;
      if (!/^AC[a-f0-9]{32}$/i.test(sid)) fail("Conta Twilio inválida.");
      const contentSid = message.waitlist_id
        ? process.env.TWILIO_WAITLIST_CONTENT_SID!
        : process.env.TWILIO_REMINDER_CONTENT_SID!;
      const params = new URLSearchParams({
        From: process.env.TWILIO_WHATSAPP_FROM!,
        To: `whatsapp:+55${message.destination}`,
        ContentSid: contentSid,
        ContentVariables: JSON.stringify(message.payload),
      });
      const r = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: params,
          signal: AbortSignal.timeout(15000),
          redirect: "error",
        },
      );
      if (!r.ok) throw Error("Twilio recusou o envio.");
      return;
    }
    const url = new URL(
      process.env.WHATSAPP_RELAY_URL || "https://invalid.invalid",
    );
    if (url.protocol !== "https:" || !process.env.WHATSAPP_RELAY_TOKEN)
      fail("Configure o provedor de WhatsApp.");
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.WHATSAPP_RELAY_TOKEN}`,
        "Idempotency-Key": message.id,
      },
      body: JSON.stringify({
        id: message.id,
        to: `55${message.destination}`,
        text: message.body,
      }),
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });
    if (!r.ok) throw Error("O provedor recusou o envio.");
  }
}
export async function runAutomations(
  db: Database,
  send: MessageSender = sendMessage,
  demo = false,
) {
  await queueAutomations(db);
  await db.query("UPDATE automation_settings SET last_run_at=now() WHERE id=1");
  if (isDemo() && !demo) return { demo: true, sent: 0 };
  let sent = 0;
  for (let i = 0; i < 25; i++) {
    const message = await locked(db, async (tx) => {
      const m = (
        await tx.query(
          "SELECT * FROM outbound_messages WHERE status='queued' AND due_at<=now() ORDER BY due_at LIMIT 1 FOR UPDATE",
        )
      ).rows[0];
      if (!m) return null;
      if (m.appointment_id) {
        const a = (
          await tx.query(
            "SELECT start_at,status FROM appointments WHERE id=$1",
            [m.appointment_id],
          )
        ).rows[0];
        if (
          !a ||
          !["pending", "confirmed"].includes(a.status) ||
          new Date(a.start_at) <= new Date() ||
          !m.dedupe_key.endsWith(new Date(a.start_at).toISOString())
        ) {
          await tx.query(
            "UPDATE outbound_messages SET status='cancelled' WHERE id=$1",
            [m.id],
          );
          return { skip: true };
        }
      }
      if (m.waitlist_id) {
        const offerId = String(m.dedupe_key).replace(/^offer:/, "");
        if (
          !(
            await tx.query(
              "SELECT o.id FROM waitlist_offers o JOIN waitlist w ON w.id=o.waitlist_id WHERE o.id=$1 AND o.expires_at>now() AND o.accepted_at IS NULL AND w.status='waiting'",
              [offerId],
            )
          ).rows.length
        ) {
          await tx.query(
            "UPDATE outbound_messages SET status='cancelled' WHERE id=$1",
            [m.id],
          );
          return { skip: true };
        }
      }
      const config = (
        await tx.query("SELECT * FROM automation_settings WHERE id=1")
      ).rows[0];
      if (
        (m.appointment_id && !config.reminders) ||
        (m.waitlist_id && !config.waitlist)
      ) {
        await tx.query(
          "UPDATE outbound_messages SET status='cancelled' WHERE id=$1",
          [m.id],
        );
        return { skip: true };
      }
      await tx.query(
        "UPDATE outbound_messages SET status='sending',attempts=attempts+1,due_at=now() WHERE id=$1",
        [m.id],
      );
      return m;
    });
    if (!message) break;
    if (message.skip) continue;
    try {
      await send(message);
      await db.query(
        "UPDATE outbound_messages SET status='sent',sent_at=now(),last_error=NULL WHERE id=$1",
        [message.id],
      );
      sent++;
    } catch {
      await db.query(
        "UPDATE outbound_messages SET status='failed',last_error='Entrega não confirmada. Confira o provedor antes de tentar novamente.' WHERE id=$1",
        [message.id],
      );
    }
  }
  return { sent };
}
export async function waitlistOffer(db: Database, token: string) {
  if (token.length < 32 || token.length > 100) fail("Convite inválido.", 404);
  const o = (
    await db.query(
      "SELECT o.*,w.name,w.service_id,s.name AS service_name,p.name AS professional_name FROM waitlist_offers o JOIN waitlist w ON w.id=o.waitlist_id JOIN services s ON s.id=w.service_id JOIN professionals p ON p.id=o.professional_id WHERE token_hash=$1 AND o.expires_at>now() AND o.accepted_at IS NULL",
      [hash(token)],
    )
  ).rows[0];
  if (!o) fail("Este convite expirou ou já foi utilizado.", 410);
  return {
    name: o.name,
    service: o.service_name,
    start: o.start_at,
    professional: o.professional_name,
    expires: o.expires_at,
    timezone: (await settings(db)).timezone,
  };
}
export async function acceptOffer(db: Database, token: string) {
  return locked(db, async (tx) => {
    const o = (
      await tx.query(
        "SELECT o.*,w.name,w.phone,w.service_id,w.status AS waitlist_status FROM waitlist_offers o JOIN waitlist w ON w.id=o.waitlist_id WHERE token_hash=$1 AND expires_at>now()",
        [hash(token)],
      )
    ).rows[0];
    if (!o || o.accepted_at || o.waitlist_status !== "waiting")
      fail("Este convite expirou ou já foi utilizado.", 410);
    const r = await bookInTransaction(tx, {
      name: o.name,
      phone: o.phone,
      email: "",
      communication: true,
      serviceIds: [o.service_id],
      professionalId: o.professional_id,
      start: new Date(o.start_at).toISOString(),
      key: `waitlist-offer:${hash(o.id)}`,
      source: "public",
    });
    await tx.query(
      "UPDATE waitlist_offers SET accepted_at=now(),appointment_id=$1 WHERE id=$2",
      [r.id, o.id],
    );
    await tx.query("UPDATE waitlist SET status='booked' WHERE id=$1", [
      o.waitlist_id,
    ]);
    await audit(tx, "waitlist.accepted", o.waitlist_id, "visitor");
    return r;
  });
}
