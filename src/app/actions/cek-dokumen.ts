"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  extractCanonicalFromPdf,
  hashFileBuffer,
  nilaiIntegritas,
  type HasilIntegritas,
} from "@/lib/dokumen-integritas";
import { computeSignatureHash, type SignPayload } from "@/lib/sign";
import type { SuratSignatureRow } from "@/lib/types";

export type HasilCekDokumen = {
  found: boolean;
  perihal?: string;
  nomor?: string;
  token?: string | null;
  penanda?: string | null;
  waktu?: string | null;
  signatureOk?: boolean;
  integritas: HasilIntegritas;
};

/** Unggah PDF lalu bandingkan hash berkas + hash teks dengan dokumen saat TTD. */
export async function cekDokumenUploadAction(formData: FormData): Promise<HasilCekDokumen> {
  const file = formData.get("berkas");
  const kode = String(formData.get("kode") ?? "")
    .trim()
    .toUpperCase();
  const token = String(formData.get("token") ?? "").trim();

  if (!(file instanceof File) || file.size === 0) {
    return {
      found: false,
      integritas: nilaiIntegritas({
        signed: false,
        expectedFileHash: null,
        expectedTextHash: null,
        uploadedFileHash: null,
        uploadedTextHash: null,
        textReadable: false,
      }),
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const uploadedFileHash = hashFileBuffer(buffer);
  let uploadedTextHash: string | null = null;
  let textReadable = false;
  if ((file.type || "").includes("pdf") || file.name.toLowerCase().endsWith(".pdf")) {
    try {
      const teks = await extractCanonicalFromPdf(buffer);
      uploadedTextHash = teks.textHash;
      textReadable = teks.rawLength > 20;
    } catch {
      textReadable = false;
    }
  }

  const admin = createAdminClient();
  let suratId: string | null = null;
  let perihal = "";
  let nomor = "";
  let expectedFile: string | null = null;
  let expectedText: string | null = null;
  let isSigned = false;
  let sigToken: string | null = null;
  let penanda: string | null = null;
  let waktu: string | null = null;
  let signatureOk = false;

  if (token) {
    const { data: sig } = await admin
      .from("surat_signature")
      .select("*")
      .eq("token", token)
      .eq("tipe", "tanda_tangan")
      .maybeSingle();
    const row = sig as SuratSignatureRow | null;
    if (row) {
      suratId = row.surat_id;
      penanda = row.penanda_nama;
      waktu = row.signed_at;
      sigToken = row.token;
      try {
        signatureOk = row.is_valid && computeSignatureHash(row.payload as SignPayload) === row.hash_sha256;
      } catch {
        signatureOk = false;
      }
    }
  }

  if (!suratId && kode) {
    const { data: surat } = await admin
      .from("surat")
      .select("id, perihal, nomor_surat, is_signed, file_arsip_checksum, isi_teks_hash")
      .eq("kode_tracking", kode)
      .is("deleted_at", null)
      .maybeSingle();
    if (surat) {
      suratId = surat.id as string;
      perihal = surat.perihal as string;
      nomor = surat.nomor_surat as string;
      isSigned = Boolean(surat.is_signed);
      expectedFile = (surat.file_arsip_checksum as string | null) ?? null;
      expectedText = (surat.isi_teks_hash as string | null) ?? null;
    }
  }

  if (suratId) {
    const { data: surat } = await admin
      .from("surat")
      .select("perihal, nomor_surat, is_signed, file_arsip_checksum, isi_teks_hash")
      .eq("id", suratId)
      .maybeSingle();
    if (surat) {
      perihal = surat.perihal as string;
      nomor = surat.nomor_surat as string;
      isSigned = Boolean(surat.is_signed);
      expectedFile = (surat.file_arsip_checksum as string | null) ?? expectedFile;
      expectedText = (surat.isi_teks_hash as string | null) ?? expectedText;
    }
    if (!sigToken) {
      const { data: sig } = await admin
        .from("surat_signature")
        .select("*")
        .eq("surat_id", suratId)
        .eq("tipe", "tanda_tangan")
        .order("signed_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const row = sig as SuratSignatureRow | null;
      if (row) {
        penanda = row.penanda_nama;
        waktu = row.signed_at;
        sigToken = row.token;
        try {
          signatureOk = row.is_valid && computeSignatureHash(row.payload as SignPayload) === row.hash_sha256;
        } catch {
          signatureOk = false;
        }
      }
    }
  }

  if (!suratId) {
    return {
      found: false,
      integritas: nilaiIntegritas({
        signed: false,
        expectedFileHash: null,
        expectedTextHash: null,
        uploadedFileHash,
        uploadedTextHash,
        textReadable,
      }),
    };
  }

  const integritas = nilaiIntegritas({
    signed: isSigned && signatureOk,
    expectedFileHash: expectedFile,
    expectedTextHash: expectedText,
    uploadedFileHash,
    uploadedTextHash,
    textReadable,
  });

  // Jika TTD ada tapi hash teks belum tersimpan (data lama), tetap laporkan signature
  if (isSigned && signatureOk && !expectedText && !integritas.fileCocok) {
    return {
      found: true,
      perihal,
      nomor,
      token: sigToken,
      penanda,
      waktu,
      signatureOk,
      integritas: {
        ...integritas,
        tingkat: "tidak_terbaca",
        label: "TTD sah · hash teks belum ada",
        deskripsi:
          "Tanda tangan digital valid, tetapi sidik teks belum dicatat (surat lama). Bandingkan dengan unduhan resmi dari QR.",
      },
    };
  }

  return {
    found: true,
    perihal,
    nomor,
    token: sigToken,
    penanda,
    waktu,
    signatureOk,
    integritas:
      isSigned && !signatureOk
        ? {
            ...integritas,
            tingkat: "teks_berubah",
            label: "Tanda tangan tidak valid",
            deskripsi: "Catatan tanda tangan rusak atau dicabut.",
          }
        : integritas,
  };
}
