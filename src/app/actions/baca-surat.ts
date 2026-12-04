"use server";

import { definePDFJSModule, extractImages, extractText, getDocumentProxy } from "unpdf";
import { createWorker } from "tesseract.js";
import { parseSuratText, type SuratDraft } from "@/lib/surat-extract";
import { requireUser } from "@/lib/session";
import { isTU } from "@/lib/rbac";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";

// Pakai build serverless bawaan unpdf — jangan biarkan pdfjs-dist npm mengacaukan OCR.
definePDFJSModule(() => import("unpdf/pdfjs"));

const EMPTY: SuratDraft = {
  nomorSurat: "",
  tanggalSurat: "",
  asalTujuan: "",
  perihal: "",
  ringkasan: "",
  catatan: "",
};

/** Baca berkas surat dan usulkan isian formulir. Gagal baca tidak menghalangi input manual. */
export async function bacaSuratAction(formData: FormData): Promise<SuratDraft> {
  const user = await requireUser();
  if (!isTU(user)) {
    return { ...EMPTY, catatan: "Hanya Tata Usaha yang dapat memakai baca otomatis." };
  }
  try {
    assertRateLimit(`baca-surat:${user.id}:${await clientIp()}`, {
      limit: 20,
      windowMs: 10 * 60 * 1000,
      message: "Terlalu banyak pembacaan OCR. Coba lagi nanti.",
    });
  } catch (err) {
    return {
      ...EMPTY,
      catatan: err instanceof Error ? err.message : "Terlalu banyak permintaan.",
    };
  }

  const file = formData.get("berkas");
  if (!(file instanceof File) || file.size === 0) {
    return { ...EMPTY, catatan: "Berkas kosong." };
  }
  if (file.size > 8 * 1024 * 1024) {
    return { ...EMPTY, catatan: "Berkas terlalu besar untuk dibaca otomatis (maks. 8 MB)." };
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const text =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
        ? await textFromPdf(bytes)
        : await textFromImage(bytes);
    if (text.trim().length < 12) {
      return {
        ...EMPTY,
        catatan: "Teks pada berkas tidak terbaca. Isi data secara manual.",
      };
    }
    const draft = parseSuratText(text);
    if (!draft.nomorSurat && !draft.perihal) {
      return {
        ...draft,
        catatan:
          "PDF kampus terbaca lewat OCR, tetapi field penting masih kosong. Lengkapi manual.",
      };
    }
    return draft;
  } catch (err) {
    console.error("[baca-surat]", err);
    return { ...EMPTY, catatan: "Berkas tidak dapat dibaca otomatis. Isi data secara manual." };
  }
}

async function textFromPdf(bytes: Uint8Array) {
  // Salin buffer — PDF.js bisa "memakan" ArrayBuffer.
  const copy = () => new Uint8Array(bytes);

  try {
    const { text } = await extractText(copy(), { mergePages: true });
    const merged = Array.isArray(text) ? text.join("\n") : text;
    if (merged.trim().length >= 40) return merged;
  } catch {
    /* lanjut OCR */
  }

  return ocrPdfImages(copy());
}

/**
 * OCR tanpa @napi-rs/canvas (tidak kompatibel Turbopack/Vercel bundle).
 * Surat kampus biasanya 1 halaman berisi gambar penuh — extractImages cukup.
 */
async function ocrPdfImages(bytes: Uint8Array) {
  const images: Buffer[] = [];

  try {
    const proxy = await getDocumentProxy(new Uint8Array(bytes));
    const pages = Math.min(proxy.numPages || 1, 2);
    for (let page = 1; page <= pages; page++) {
      const embedded = await extractImages(new Uint8Array(bytes), page, { format: "png" });
      const largest = [...embedded].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (largest && largest.width >= 400 && largest.height >= 400) {
        images.push(Buffer.from(largest.data));
      }
    }
  } catch (err) {
    console.warn("[baca-surat] extractImages", err);
  }

  if (images.length === 0) return "";

  const chunks: string[] = [];
  const worker = await createWorker("ind+eng");
  try {
    for (const img of images) {
      const { data } = await worker.recognize(img);
      if (data.text?.trim()) chunks.push(data.text.trim());
    }
  } finally {
    await worker.terminate();
  }
  return chunks.join("\n\n");
}

async function textFromImage(bytes: Uint8Array) {
  const worker = await createWorker("ind+eng");
  try {
    const { data } = await worker.recognize(Buffer.from(bytes));
    return data.text ?? "";
  } finally {
    await worker.terminate();
  }
}
