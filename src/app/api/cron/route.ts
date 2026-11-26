import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { database } from "@/lib/db";
import { runAutomations } from "@/lib/automations";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const expected = process.env.CRON_SECRET,
    provided = req.headers.get("authorization")?.replace(/^Bearer /, "") || "";
  if (
    !expected ||
    expected.length < 32 ||
    Buffer.byteLength(provided) !== Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
  )
    return NextResponse.json({ error: "Acesso restrito." }, { status: 401 });
  try {
    return NextResponse.json(await runAutomations(await database()));
  } catch {
    return NextResponse.json(
      { error: "Falha no processamento. Consulte a fila de envios." },
      { status: 500 },
    );
  }
}
