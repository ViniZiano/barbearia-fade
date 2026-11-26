import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { currentUser } from "@/lib/auth";
import { database, locked } from "@/lib/db";
import { audit, DomainError, id } from "@/lib/security";
import { sanitizeImage } from "@/lib/images";
export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  let filePath: string | undefined;
  try {
    const user = await currentUser();
    if (!user || user.role !== "admin")
      return NextResponse.json({ error: "Acesso restrito." }, { status: 401 });
    const expected = new URL(
      process.env.APP_URL ||
        `${req.nextUrl.protocol}//${req.headers.get("host")}`,
    ).origin;
    if (req.headers.get("origin") !== expected)
      return NextResponse.json(
        { error: "Origem não permitida." },
        { status: 403 },
      );
    if (Number(req.headers.get("content-length") || 0) > 6 * 1024 * 1024)
      throw new DomainError("O arquivo é muito grande.", 413);
    const form = await req.formData(),
      file = form.get("image"),
      title = String(form.get("title") || "").trim(),
      consent = form.get("consent") === "true";
    if (!(file instanceof File) || title.length < 2 || title.length > 120)
      throw new DomainError("Informe um título e selecione a imagem.");
    if (!consent)
      throw new DomainError("Confirme a autorização de uso da imagem.");
    if (file.size > 5 * 1024 * 1024)
      throw new DomainError("A imagem deve ter no máximo 5 MB.");
    const bytes = await sanitizeImage(Buffer.from(await file.arrayBuffer())),
      gid = id(),
      name = gid + ".webp",
      dir =
        process.env.UPLOAD_DIR || path.join(process.cwd(), ".data", "uploads");
    await mkdir(dir, { recursive: true });
    filePath = path.join(dir, name);
    await writeFile(filePath, bytes, { flag: "wx" });
    await locked(await database(), async (tx) => {
      await tx.query(
        "INSERT INTO gallery_images(id,title,file_name,consent,user_id) VALUES($1,$2,$3,$4,$5)",
        [gid, title, name, true, user.id],
      );
      await audit(tx, "gallery.uploaded", gid, user.id);
    });
    filePath = undefined;
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (filePath) await unlink(filePath).catch(() => {});
    return NextResponse.json(
      {
        error:
          e instanceof DomainError
            ? e.message
            : "Não foi possível salvar a imagem.",
      },
      { status: e instanceof DomainError ? e.status : 500 },
    );
  }
}
