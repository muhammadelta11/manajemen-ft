"use server";

import { extractText } from "unpdf";
import { recognize } from "tesseract.js";
import { parseSuratText, type SuratDraft } from "@/lib/surat-extract";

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
  const file = formData.get("berkas");
  if (!(file instanceof File) || file.size === 0) {
    return { ...EMPTY, catatan: "Berkas kosong." };
  }
  if (file.size > 8 * 1024 * 1024) {
    return { ...EMPTY, catatan: "Berkas terlalu besar untuk dibaca otomatis (maks. 8 MB)." };
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const text = file.type === "application/pdf" ? await textFromPdf(bytes) : await textFromImage(bytes);
    if (text.trim().length < 12) {
      return {
        ...EMPTY,
        catatan: "Teks pada berkas tidak terbaca. Isi data secara manual.",
      };
    }
    return parseSuratText(text);
  } catch {
    return { ...EMPTY, catatan: "Berkas tidak dapat dibaca otomatis. Isi data secara manual." };
  }
}

async function textFromPdf(bytes: Uint8Array) {
  const { text } = await extractText(bytes, { mergePages: true });
  const merged = Array.isArray(text) ? text.join("\n") : text;
  if (merged.trim().length >= 40) return merged;
  return "";
}

async function textFromImage(bytes: Uint8Array) {
  const result = await recognize(Buffer.from(bytes), "ind+eng");
  return result.data.text ?? "";
}
