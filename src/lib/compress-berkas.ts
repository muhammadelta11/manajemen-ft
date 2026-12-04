import sharp from "sharp";
import { PDFDocument } from "pdf-lib";

const MAX_EDGE = 1600;
const JPEG_QUALITY = 72;

export type CompressedBerkas = {
  buffer: Buffer;
  mime: string;
  ext: "pdf" | "jpg" | "png";
  before: number;
  after: number;
};

/**
 * Perkecil berkas sebelum disimpan (otomatis di setiap upload).
 * - Gambar → resize max 1600px + JPEG q72
 * - PDF → rewrite ringan (object streams). Teks tidak diraster agar hash keaslian tetap valid.
 */
export async function compressBerkas(mime: string, input: Buffer): Promise<CompressedBerkas> {
  const before = input.length;

  if (mime === "image/jpeg" || mime === "image/jpg" || mime === "image/png") {
    try {
      const out = await sharp(input)
        .rotate()
        .resize({
          width: MAX_EDGE,
          height: MAX_EDGE,
          fit: "inside",
          withoutEnlargement: true,
        })
        .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
        .toBuffer();
      if (out.length <= before * 1.05) {
        return { buffer: out, mime: "image/jpeg", ext: "jpg", before, after: out.length };
      }
    } catch {
      /* pakai asli */
    }
    return {
      buffer: input,
      mime,
      ext: mime.includes("png") ? "png" : "jpg",
      before,
      after: before,
    };
  }

  if (mime === "application/pdf") {
    try {
      const doc = await PDFDocument.load(input, { ignoreEncryption: true, updateMetadata: false });
      const saved = Buffer.from(
        await doc.save({
          useObjectStreams: true,
          addDefaultPage: false,
          objectsPerTick: 50,
        }),
      );
      if (saved.length > 0 && saved.length <= before * 1.02) {
        return { buffer: saved, mime: "application/pdf", ext: "pdf", before, after: saved.length };
      }
    } catch {
      /* pakai asli */
    }
    return { buffer: input, mime: "application/pdf", ext: "pdf", before, after: before };
  }

  return {
    buffer: input,
    mime,
    ext: mime.includes("png") ? "png" : mime.includes("pdf") ? "pdf" : "jpg",
    before,
    after: before,
  };
}
