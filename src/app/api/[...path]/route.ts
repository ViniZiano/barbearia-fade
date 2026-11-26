import {
  CLIENT_COOKIE,
  CLIENT_SESSION_SECONDS,
  clientSession,
  loginClient,
  recoverClient,
  logoutClient,
  clientDashboard,
  clientSlots,
  clientAppointmentAction,
  clientProfile,
  clientSecurity,
  claimClientReservation,
} from "@/lib/client-accounts";
import {
  notificationPage,
  notificationAction,
  notificationHistory,
} from "@/lib/notifications";
import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { requestClientSignup, verifyClientSignup } from "@/lib/client-signup";
import { ZodError } from "zod";
import { database, isDemo, locked, settings } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { DomainError, fail, hash, rateLimit } from "@/lib/security";
import {
  adminAction,
  book,
  changeAppointment,
  joinWaitlist,
  reservation,
  snapshot,
  snapshotRevision,
} from "@/lib/service";
import { availability } from "@/lib/availability";
import { issueSession, sessionSeconds } from "@/lib/session-policy";
import { adminPasswordMatches } from "@/lib/admin-password";
import { growthData, preferenceData } from "@/lib/growth";
import { acceptOffer, waitlistOffer } from "@/lib/automations";
import {
  createDeposit,
  handlePaymentWebhook,
  paymentConfigured,
} from "@/lib/deposits";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handler(req: NextRequest) {
  try {
    const path = req.nextUrl.pathname.replace("/api/", ""),
      db = await database();
    if (path === "payments/webhook" && req.method === "POST")
      return NextResponse.json(await handlePaymentWebhook(db, req));
    const json = (v: unknown, status = 200) =>
      NextResponse.json(v, {
        status,
        headers: { "Cache-Control": "no-store" },
      });
    const clientToken = req.cookies.get(CLIENT_COOKIE)?.value;
    const requireClient = async () => {
      const a = await clientSession(clientToken, db);
      if (!a) fail("Entre na sua conta para continuar.", 401);
      return a;
    };
    const withClientCookie = (value: Record<string, any>, status = 200) => {
      const { token, ...body } = value;
      const response = json(body, status);
      if (token)
        response.cookies.set(CLIENT_COOKIE, token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          maxAge: CLIENT_SESSION_SECONDS,
        });
      return response;
    };
    if (req.method === "GET") {
      if (path === "offer") {
        await rateLimit(db, "offer-read", 500);
        return json(
          await waitlistOffer(db, req.nextUrl.searchParams.get("token") || ""),
        );
      }
      if (path === "client/me")
        return json({
          account: await clientSession(clientToken, db),
          demo: isDemo(),
        });
      if (path === "client/dashboard" || path === "client/export") {
        const a = await requireClient();
        return json(await clientDashboard(a.id, db));
      }
      if (path === "client/slots") {
        const a = await requireClient();
        return json(
          await clientSlots(
            a.id,
            req.nextUrl.searchParams.get("id") || "",
            req.nextUrl.searchParams.get("date") || "",
            db,
          ),
        );
      }
      if (path === "public") {
        const s = await settings(db);
        return json({
          demo: isDemo(),
          settings: {
            name: s.name,
            professional: s.professional,
            address: s.address,
            phone: s.phone,
            timezone: s.timezone,
            cancellationHours: s.cancellationHours,
            horizon: s.horizon,
            requireConfirmation: s.requireConfirmation,
          },
          services: (
            await db.query(
              "SELECT * FROM services WHERE active=true ORDER BY price",
            )
          ).rows,
          professionals: (
            await db.query(
              "SELECT id,name,specialty FROM professionals WHERE active=true ORDER BY id='ph' DESC,name",
            )
          ).rows,
          deposit: {
            enabled: paymentConfigured(),
            percent: (
              await db.query(
                "SELECT deposit_percent FROM automation_settings WHERE id=1",
              )
            ).rows[0].deposit_percent,
          },
        });
      }
      if (path === "slots") {
        const exclude = req.nextUrl.searchParams.get("exclude");
        if (exclude && !(await currentUser()))
          fail("Entre para remarcar pelo painel.", 401);
        return json({
          slots: await availability(
            db,
            req.nextUrl.searchParams.get("date") || "",
            (req.nextUrl.searchParams.get("services") || "")
              .split(",")
              .filter(Boolean),
            exclude || undefined,
            new Date(),
            req.nextUrl.searchParams.get("professional") || "ph",
          ),
        });
      }
      if (path === "reservation") {
        const token = req.nextUrl.searchParams.get("token") || "";
        await rateLimit(db, "token-global", 1000);
        return json(await reservation(db, token));
      }
      if (path === "me")
        return json({ user: await currentUser(), demo: isDemo() });
      const user = await currentUser();
      if (!user) fail("Entre na sua conta para continuar.", 401);
      if (user.role !== "admin") fail("Acesso restrito ao administrador.", 403);
      if (path === "growth")
        return json(
          await growthData(
            db,
            Math.min(
              365,
              Math.max(1, Number(req.nextUrl.searchParams.get("days")) || 30),
            ),
          ),
        );
      if (path === "growth/preferences")
        return json(
          await preferenceData(
            db,
            req.nextUrl.searchParams.get("customer") || "",
          ),
        );
      if (path === "notifications")
        return json(
          await notificationPage(user.id, {
            cursor: req.nextUrl.searchParams.get("cursor") || undefined,
            archived: req.nextUrl.searchParams.get("archived") === "true",
          }),
        );
      if (path === "notifications/history")
        return json(
          await notificationHistory(
            user.id,
            req.nextUrl.searchParams.get("id") || "",
          ),
        );
      if (path === "snapshot") return json(await snapshot(undefined, user.id));
      if (path === "snapshot/revision")
        return json({ revision: await snapshotRevision(db) });
      fail("Recurso não encontrado.", 404);
    }
    if (req.method !== "POST") fail("Método não permitido.", 405);
    const origin = req.headers.get("origin");
    const expectedOrigin = new URL(
      process.env.APP_URL ||
        `${req.nextUrl.protocol}//${req.headers.get("host")}`,
    ).origin;
    if (!origin || origin !== expectedOrigin)
      fail("Origem não permitida.", 403);
    if (!req.headers.get("content-type")?.includes("application/json"))
      fail("Formato inválido.", 415);
    const text = await req.text();
    if (text.length > 20000) fail("Requisição muito grande.", 413);
    const p = JSON.parse(text);
    if (path === "offer") {
      await rateLimit(db, "offer-accept", 100);
      return json(await acceptOffer(db, String(p.token || "")), 201);
    }
    if (path === "deposit") {
      await rateLimit(db, "deposit-checkout", 100);
      return json(await createDeposit(db, String(p.token || "")));
    }
    if (path === "client/register")
      return json(
        await requestClientSignup(p, db, undefined, (delivery) =>
          after(delivery),
        ),
        202,
      );
    if (path === "client/verify")
      return withClientCookie(await verifyClientSignup(p, clientToken, db));
    if (path === "client/login")
      return withClientCookie(await loginClient(p, clientToken, db));
    if (path === "client/recover") {
      const result = await recoverClient(p, db);
      const response = json(result);
      response.cookies.delete(CLIENT_COOKIE);
      return response;
    }
    if (path === "client/logout") {
      await logoutClient(clientToken, db);
      const response = json({ ok: true });
      response.cookies.delete(CLIENT_COOKIE);
      return response;
    }
    if (path.startsWith("client/")) {
      const a = await requireClient();
      if (path === "client/appointment")
        return json(await clientAppointmentAction(a.id, p, db));
      if (path === "client/profile")
        return json(await clientProfile(a.id, p, db));
      if (path === "client/claim") {
        await rateLimit(db, "client-claim:" + a.id, 15);
        return json(
          await locked(db, (tx) =>
            claimClientReservation(tx, a.id, String(p.token || "")),
          ),
        );
      }
      if (path === "client/security") {
        const result = await clientSecurity(a.id, p, db);
        const response = json(result);
        response.cookies.delete(CLIENT_COOKIE);
        return response;
      }
      fail("Recurso não encontrado.", 404);
    }
    if (path === "login") {
      if (p.demo && isDemo()) await rateLimit(db, "demo-login", 1000);
      else {
        await rateLimit(db, "login-global", 100);
        await rateLimit(db, `login:${String(p.email).toLowerCase()}`, 10);
      }
      let user;
      if (p.demo && isDemo())
        user = (await db.query("SELECT * FROM users WHERE id='demo'")).rows[0];
      else {
        user = (
          await db.query("SELECT * FROM users WHERE email=$1", [
            String(p.email || "")
              .trim()
              .toLowerCase(),
          ])
        ).rows[0];
        if (
          typeof p.password !== "string" ||
          p.password.length > 200 ||
          !adminPasswordMatches(p.password, user?.password_hash)
        )
          fail("E-mail ou senha incorretos.", 401);
      }
      if (!user) fail("Acesso indisponível.", 401);
      if (user.role !== "admin") fail("Acesso restrito ao administrador.", 403);
      const token = await issueSession(
        db,
        "admin",
        user.id,
        req.cookies.get("ph_session")?.value,
      );
      const res = json({ ok: true });
      res.cookies.set("ph_session", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: sessionSeconds("admin"),
      });
      return res;
    }
    if (path === "logout") {
      const token = req.cookies.get("ph_session")?.value;
      if (token)
        await db.query("DELETE FROM sessions WHERE id=$1", [hash(token)]);
      const res = json({ ok: true });
      res.cookies.delete("ph_session");
      return res;
    }
    if (path === "book") {
      await rateLimit(db, "booking-global", 500);
      await rateLimit(db, `booking:${hash(String(p.phone))}`, 15);
      const user = await currentUser();
      const manual =
        user?.role === "admin" &&
        ["manual", "phone", "whatsapp", "walkin"].includes(p.source);
      const client = manual ? null : await clientSession(clientToken, db);
      if (client && !client.phone)
        fail("Complete seu WhatsApp em Minha Conta antes de reservar.", 409);
      if (p.expectClient && !client)
        fail(
          "Sua sessão terminou. Entre novamente para salvar na sua conta.",
          401,
        );
      return json(
        await book(
          p,
          client ? "visitor" : user?.id || "visitor",
          undefined,
          client?.id,
        ),
        201,
      );
    }
    if (path === "waitlist") {
      await rateLimit(db, "waitlist-global", 200);
      return json(await joinWaitlist(p), 201);
    }
    if (path === "reservation") {
      await rateLimit(db, "reservation-mutation-global", 300);
      return json(
        await locked(db, async (tx) => {
          const r = await reservation(tx, String(p.token || ""));
          return changeAppointment(
            tx,
            r.appointment.id,
            String(p.action),
            p,
            "reservation-link",
            true,
          );
        }),
      );
    }
    const user = await currentUser();
    if (!user) fail("Sua sessão expirou. Entre novamente.", 401);
    if (user.role !== "admin") fail("Acesso restrito ao administrador.", 403);
    if (path === "notifications")
      return json(await notificationAction(user.id, p));
    if (path === "action")
      return json(
        await adminAction(String(p.action), p.payload || {}, user.id),
      );
    fail("Recurso não encontrado.", 404);
  } catch (e) {
    if (e instanceof ZodError)
      return NextResponse.json(
        { error: e.issues[0]?.message || "Revise os campos informados." },
        { status: 400 },
      );
    if (e instanceof DomainError)
      return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof SyntaxError)
      return NextResponse.json(
        { error: "Requisição inválida." },
        { status: 400 },
      );
    const code = (e as { code?: string }).code;
    if (code === "23P01")
      return NextResponse.json(
        {
          error:
            "Existe uma reserva ou bloqueio neste período. Resolva o conflito antes de continuar.",
        },
        { status: 409 },
      );
    if (code === "23505")
      return NextResponse.json(
        {
          error:
            "Este registro já existe. Atualize os dados e tente novamente.",
        },
        { status: 409 },
      );
    console.error("Falha de operação", {
      code: code || "unknown",
      type: e instanceof Error ? e.name : "unknown",
    });
    return NextResponse.json(
      { error: "Não foi possível concluir a operação. Tente novamente." },
      { status: 500 },
    );
  }
}
export { handler as GET, handler as POST };
