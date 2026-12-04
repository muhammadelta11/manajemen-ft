"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  extractCanonicalFromPdf,
  hashFileBuffer,
  nilaiIntegritas,
  type HasilIntegritas,
} from "@/lib/dokumen-integritas";
import { computeSignatureHash, type SignPayload } from "@/lib/sign";
import { parseSuratText } from "@/lib/surat-extract";
import type { SuratSignatureRow } from "@/lib/types";

export type HasilCekDokumen = {
  found: boolean;
  perihal?: string;
  nomor?: string;
  token?: string | null;
  penanda?: string | null;
  waktu?: string | null;
  signatureOk?: boolean;
  pesan?: string;
  integritas: HasilIntegritas;
};

type SuratCekRow = {
  id: string;
  perihal: string;
  nomor_surat: string;
  is_signed: boolean;
  file_arsip_checksum: string | null;
  isi_teks_hash: string | null;
  signed_pdf_checksum?: string | null;
  signed_pdf_base64?: string | null;
  kode_tracking?: string | null;
};

async function loadDeanSignature(admin: ReturnType<typeof createAdminClient>, suratId: string) {
  const { data: sig } = await admin
    .from("surat_signature")
    .select("*")
    .eq("surat_id", suratId)
    .eq("tipe", "tanda_tangan")
    .order("signed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = sig as SuratSignatureRow | null;
  if (!row) return { sigToken: null as string | null, penanda: null as string | null, waktu: null as string | null, signatureOk: false };
  let signatureOk = false;
  try {
    signatureOk = row.is_valid && computeSignatureHash(row.payload as SignPayload) === row.hash_sha256;
  } catch {
    signatureOk = false;
  }
  return {
    sigToken: row.token,
    penanda: row.penanda_nama,
    waktu: row.signed_at,
    signatureOk,
  };
}

/** Unggah PDF lalu bandingkan hash berkas + hash teks dengan dokumen saat TTD. */
export async function cekDokumenUploadAction(formData: FormData): Promise<HasilCekDokumen> {
  const file = formData.get("berkas");
  const kode = String(formData.get("kode") ?? "")
    .trim()
    .toUpperCase();
  const token = String(formData.get("token") ?? "").trim();

  const emptyIntegritas = (uploadedFileHash: string | null, uploadedTextHash: string | null, textReadable: boolean) =>
    nilaiIntegritas({
      signed: false,
      expectedFileHash: null,
      expectedTextHash: null,
      uploadedFileHash,
      uploadedTextHash,
      textReadable,
    });

  if (!(file instanceof File) || file.size === 0) {
    return {
      found: false,
      pesan: "Berkas PDF kosong.",
      integritas: emptyIntegritas(null, null, false),
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const uploadedFileHash = hashFileBuffer(buffer);
  let uploadedTextHash: string | null = null;
  let textReadable = false;
  let canonicalText = "";
  if ((file.type || "").includes("pdf") || file.name.toLowerCase().endsWith(".pdf")) {
    try {
      const teks = await extractCanonicalFromPdf(buffer);
      uploadedTextHash = teks.textHash;
      textReadable = teks.rawLength > 20;
      canonicalText = teks.canonical;
    } catch {
      textReadable = false;
    }
  }

  const admin = createAdminClient();
  let surat: SuratCekRow | null = null;
  let sigToken: string | null = null;
  let penanda: string | null = null;
  let waktu: string | null = null;
  let signatureOk = false;
  let matchedSignedPdf = false;

  const suratSelectFull =
    "id, perihal, nomor_surat, is_signed, file_arsip_checksum, isi_teks_hash, signed_pdf_checksum, signed_pdf_base64, kode_tracking";
  const suratSelectBasic =
    "id, perihal, nomor_surat, is_signed, file_arsip_checksum, isi_teks_hash, signed_pdf_base64, kode_tracking";
  const probe = await admin.from("surat").select(suratSelectFull).limit(1);
  const suratCols =
    probe.error && /signed_pdf_checksum|schema cache/i.test(probe.error.message)
      ? suratSelectBasic
      : suratSelectFull;

  // 1) Token QR Dekan
  if (token) {
    const { data: sig } = await admin
      .from("surat_signature")
      .select("*")
      .eq("token", token)
      .eq("tipe", "tanda_tangan")
      .maybeSingle();
    const row = sig as SuratSignatureRow | null;
    if (row) {
      sigToken = row.token;
      penanda = row.penanda_nama;
      waktu = row.signed_at;
      try {
        signatureOk = row.is_valid && computeSignatureHash(row.payload as SignPayload) === row.hash_sha256;
      } catch {
        signatureOk = false;
      }
      const { data } = await admin
        .from("surat")
        .select(suratCols)
        .eq("id", row.surat_id)
        .is("deleted_at", null)
        .maybeSingle();
      surat = (data as unknown as SuratCekRow | null) ?? null;
    }
  }

  // 2) Kode pelacakan (FT-K-… / FT-M-…)
  if (!surat && kode) {
    const { data } = await admin
      .from("surat")
      .select(suratCols)
      .eq("kode_tracking", kode)
      .is("deleted_at", null)
      .maybeSingle();
    surat = (data as unknown as SuratCekRow | null) ?? null;
  }

  // 3) Hash PDF bertanda (hasil TTD) atau hash berkas asli
  if (!surat && suratCols.includes("signed_pdf_checksum")) {
    const { data: bySigned } = await admin
      .from("surat")
      .select(suratCols)
      .eq("signed_pdf_checksum", uploadedFileHash)
      .is("deleted_at", null)
      .maybeSingle();
    if (bySigned) {
      surat = bySigned as unknown as SuratCekRow;
      matchedSignedPdf = true;
    }
  }

  if (!surat) {
    const { data: byAsli } = await admin
      .from("surat")
      .select(suratCols)
      .eq("file_arsip_checksum", uploadedFileHash)
      .is("deleted_at", null)
      .maybeSingle();
    surat = (byAsli as unknown as SuratCekRow | null) ?? null;
  }

  // 4) Nomor surat dari isi PDF (keluar tanpa isi kode tetap ketemu)
  if (!surat && canonicalText) {
    const draft = parseSuratText(canonicalText);
    const nomor = draft.nomorSurat.trim();
    if (nomor.length >= 5) {
      const { data: list } = await admin
        .from("surat")
        .select(suratCols)
        .eq("nomor_surat", nomor)
        .is("deleted_at", null)
        .order("is_signed", { ascending: false })
        .order("updated_at", { ascending: false })
        .limit(5);
      const candidates = (list as unknown as SuratCekRow[] | null) ?? [];
      // Utamakan yang sudah ditandatangani; cocokkan hash PDF bertanda bila ada
      for (const c of candidates) {
        if (c.signed_pdf_checksum && c.signed_pdf_checksum === uploadedFileHash) {
          surat = c;
          matchedSignedPdf = true;
          break;
        }
      }
      if (!surat) {
        for (const c of candidates) {
          if (c.signed_pdf_base64) {
            const signedBuf = Buffer.from(c.signed_pdf_base64, "base64");
            if (hashFileBuffer(signedBuf) === uploadedFileHash) {
              surat = c;
              matchedSignedPdf = true;
              break;
            }
          }
        }
      }
      if (!surat && candidates.length) {
        surat = candidates.find((c) => c.is_signed) ?? candidates[0] ?? null;
      }
    }
  }

  if (!surat) {
    return {
      found: false,
      pesan:
        "Surat tidak ditemukan. Unggah PDF bertanda dari sistem, atau isi kode pelacakan (FT-K-… / FT-M-…) / token QR. Surat keluar juga punya kode FT-K — tidak harus lewat surat masuk.",
      integritas: emptyIntegritas(uploadedFileHash, uploadedTextHash, textReadable),
    };
  }

  if (!sigToken) {
    const dean = await loadDeanSignature(admin, surat.id);
    sigToken = dean.sigToken;
    penanda = dean.penanda;
    waktu = dean.waktu;
    signatureOk = dean.signatureOk;
  }

  if (
    !matchedSignedPdf &&
    surat.signed_pdf_checksum &&
    surat.signed_pdf_checksum === uploadedFileHash
  ) {
    matchedSignedPdf = true;
  }

  const expectedFile = matchedSignedPdf
    ? surat.signed_pdf_checksum ?? uploadedFileHash
    : surat.file_arsip_checksum;
  const expectedText = surat.isi_teks_hash;
  const isSigned = Boolean(surat.is_signed);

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
      perihal: surat.perihal,
      nomor: surat.nomor_surat,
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
    perihal: surat.perihal,
    nomor: surat.nomor_surat,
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
