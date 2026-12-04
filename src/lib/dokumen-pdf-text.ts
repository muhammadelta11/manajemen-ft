import "server-only";

import { createHash } from "crypto";
import { definePDFJSModule, extractImages, extractText, getDocumentProxy } from "unpdf";
import { createWorker } from "tesseract.js";
import { canonicalizeText } from "@/lib/dokumen-integritas";

definePDFJSModule(() => import("unpdf/pdfjs"));

export function hashText(canonical: string): string {
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function hashFileBuffer(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export type ExtractPdfTextOptions = {
  /**
   * OCR jika layer teks hampir kosong (PDF gambar).
   * Matikan di jalur TTD Dekan agar pengesahan tidak lambat/timeout.
   */
  ocr?: boolean;
};

/**
 * Ambil teks PDF: layer teks jika ada, atau OCR opsional untuk surat gambar.
 * Server-only (tesseract/sharp/unpdf).
 */
export async function extractCanonicalFromPdf(
  buffer: Buffer,
  options: ExtractPdfTextOptions = {},
): Promise<{
  canonical: string;
  textHash: string;
  rawLength: number;
  raw: string;
  viaOcr: boolean;
}> {
  const allowOcr = options.ocr !== false;
  const bytes = new Uint8Array(buffer);
  let joined = "";
  let viaOcr = false;

  try {
    const { text } = await extractText(new Uint8Array(bytes), { mergePages: true });
    joined = Array.isArray(text) ? text.join("\n") : String(text ?? "");
  } catch {
    joined = "";
  }

  if (allowOcr && joined.trim().length < 40) {
    const ocr = await ocrPdfPageImages(bytes);
    if (ocr.trim().length > joined.trim().length) {
      joined = ocr;
      viaOcr = true;
    }
  }

  const canonical = canonicalizeText(joined);
  return {
    canonical,
    textHash: hashText(canonical || "__empty__"),
    rawLength: joined.length,
    raw: joined,
    viaOcr,
  };
}

async function ocrPdfPageImages(bytes: Uint8Array): Promise<string> {
  let png: Buffer | null = null;
  try {
    const proxy = await getDocumentProxy(new Uint8Array(bytes));
    const pageCount = proxy.numPages || 1;
    const embedded = await extractImages(new Uint8Array(bytes), 1, { format: "png" });
    const best = [...embedded].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (best && best.width >= 400 && best.height >= 400) {
      png = Buffer.from(best.data);
    }
    if (!png && pageCount > 1) {
      const last = await extractImages(new Uint8Array(bytes), pageCount, { format: "png" });
      const b2 = [...last].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (b2 && b2.width >= 400 && b2.height >= 400) png = Buffer.from(b2.data);
    }
  } catch (err) {
    console.warn("[extractCanonicalFromPdf] extractImages", err);
  }

  if (!png) return "";

  try {
    const { default: sharp } = await import("sharp");
    png = await sharp(png)
      .rotate()
      .resize({ width: 1400, withoutEnlargement: true })
      .greyscale()
      .png()
      .toBuffer();
  } catch {
    /* OCR tanpa resize */
  }

  const worker = await createWorker("ind+eng");
  try {
    const { data } = await worker.recognize(png);
    return data.text?.trim() ?? "";
  } finally {
    await worker.terminate();
  }
}
