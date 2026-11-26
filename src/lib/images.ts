import sharp from "sharp";
import { DomainError } from "./security";
export async function sanitizeImage(bytes: Buffer) {
  if (bytes.length > 5 * 1024 * 1024)
    throw new DomainError("A imagem deve ter no máximo 5 MB.");
  try {
    const image = sharp(bytes, {
      limitInputPixels: 20_000_000,
      animated: false,
    });
    const meta = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(meta.format || "")) throw new Error();
    return await image
      .rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    throw new DomainError(
      "Envie uma imagem JPEG, PNG ou WebP válida (até 20 megapixels).",
    );
  }
}
