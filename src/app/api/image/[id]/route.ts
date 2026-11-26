import { readFile } from "node:fs/promises";
import path from "node:path";
import { currentUser } from "@/lib/auth";
import { database } from "@/lib/db";
export const runtime = "nodejs";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await currentUser();
  if (!user || user.role !== "admin")
    return new Response(null, { status: 401 });
  const { id } = await params;
  if (!/^[a-f0-9]{32}$/.test(id)) return new Response(null, { status: 404 });
  const db = await database();
  const row = (
    await db.query("SELECT file_name FROM gallery_images WHERE id=$1", [id])
  ).rows[0];
  if (!row) return new Response(null, { status: 404 });
  try {
    const b = await readFile(
      /* turbopackIgnore: true */
      path.join(
        /* turbopackIgnore: true */
        process.env.UPLOAD_DIR || path.join(process.cwd(), ".data", "uploads"),
        row.file_name,
      ),
    );
    return new Response(b, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
