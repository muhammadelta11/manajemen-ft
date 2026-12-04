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
   * - true: OCR jika layer teks hampir kosong (default)
   * - false: hanya layer teks (cepat; untuk TTD)
   * - "force": selalu OCR gambar halaman (untuk bandingkan keaslian adil vs arsip scan)
   */
  ocr?: boolean | "force";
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
  const ocrMode = options.ocr === undefined ? true : options.ocr;
  const bytes = new Uint8Array(buffer);
  let joined = "";
  let viaOcr = false;

  if (ocrMode === "force") {
    joined = await ocrPdfPageImages(bytes);
    viaOcr = joined.trim().length > 0;
  } else {
    try {
      const { text } = await extractText(new Uint8Array(bytes), { mergePages: true });
      joined = Array.isArray(text) ? text.join("\n") : String(text ?? "");
    } catch {
      joined = "";
    }

    if (ocrMode === true && joined.trim().length < 40) {
      const ocr = await ocrPdfPageImages(bytes);
      if (ocr.trim().length > joined.trim().length) {
        joined = ocr;
        viaOcr = true;
      }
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

async function extractPrimaryPagePng(bytes: Uint8Array): Promise<Buffer | null> {
  try {
    const proxy = await getDocumentProxy(new Uint8Array(bytes));
    const pageCount = proxy.numPages || 1;
    const embedded = await extractImages(new Uint8Array(bytes), 1, { format: "png" });
    const best = [...embedded].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (best && best.width >= 400 && best.height >= 400) {
      return Buffer.from(best.data);
    }
    if (pageCount > 1) {
      const last = await extractImages(new Uint8Array(bytes), pageCount, { format: "png" });
      const b2 = [...last].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (b2 && b2.width >= 400 && b2.height >= 400) return Buffer.from(b2.data);
    }
  } catch (err) {
    console.warn("[pdfPrimaryImage] extractImages", err);
  }
  return null;
}

async function ocrPdfPageImages(bytes: Uint8Array): Promise<string> {
  let png = await extractPrimaryPagePng(bytes);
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

/**
 * Difference hash halaman (gambar utama) — menangkap ubahan visual kecil
 * yang sering luput OCR (misalnya titik tambahan).
 */
export async function pdfPageVisualHash(buffer: Buffer): Promise<bigint | null> {
  const bytes = new Uint8Array(buffer);
  const png = await extractPrimaryPagePng(bytes);
  if (!png) return null;

  try {
    const { default: sharp } = await import("sharp");
    const { data } = await sharp(png)
      .rotate()
      .greyscale()
      .resize(17, 16, { fit: "fill" })
      .raw()
      .toBuffer({ resolveWithObject: true });

    const ZERO = BigInt(0);
    const ONE = BigInt(1);
    let hash = ZERO;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const left = data[y * 17 + x] ?? 0;
        const right = data[y * 17 + x + 1] ?? 0;
        hash = (hash << ONE) | (left < right ? ONE : ZERO);
      }
    }
    return hash;
  } catch {
    return null;
  }
}

export function visualHashDistance(a: bigint, b: bigint): number {
  const ZERO = BigInt(0);
  const ONE = BigInt(1);
  let x = a ^ b;
  let count = 0;
  while (x > ZERO) {
    count += Number(x & ONE);
    x >>= ONE;
  }
  return count;
}

/** Ubahan visual kecil (titik/coretan ringan). */
export const VISUAL_TINY_MAX = 14;
/** Perbedaan besar — tipikal re-render convert. */
export const VISUAL_RERENDER_MIN = 36;
