import { expect, it } from "vitest";
import sharp from "sharp";
import { sanitizeImage } from "../src/lib/images";
it("recusa arquivos inválidos, SVG e excesso de tamanho", async () => {
  await expect(
    sanitizeImage(Buffer.from("<script>alert(1)</script>")),
  ).rejects.toThrow("válida");
  await expect(
    sanitizeImage(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
      ),
    ),
  ).rejects.toThrow("válida");
  await expect(
    sanitizeImage(Buffer.alloc(5 * 1024 * 1024 + 1)),
  ).rejects.toThrow("5 MB");
});
it("reprocessa imagem removendo metadados e normalizando formato", async () => {
  const original = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "#171816" },
  })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Artist: "Teste privado" } } })
    .toBuffer();
  const sanitized = await sanitizeImage(original),
    meta = await sharp(sanitized).metadata();
  expect(meta.format).toBe("webp");
  expect(meta.exif).toBeUndefined();
});
