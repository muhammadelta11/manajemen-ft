"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  nilaiIntegritas,
  type HasilIntegritas,
} from "@/lib/dokumen-integritas";
import { extractCanonicalFromPdf, hashFileBuffer } from "@/lib/dokumen-pdf-text";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";
import { assertTurnstile } from "@/lib/turnstile";
import { computeSignatureHash, type SignPayload } from "@/lib/sign";
import { extractVerifyTokenFromPdf } from "@/lib/pdf-qr-token";
import { parseSuratText } from "@/lib/surat-extract";
import type { SuratSignatureRow } from "@/lib/types";

const CEK_MAX_BYTES = 8 * 1024 * 1024;

export type HasilCekDokumen = {
  found: boolean;
  perihal?: string;
  nomor?: string;
  kodeTracking?: string | null;
  token?: string | null;
  suratId?: string;
  /** TTD Dekan */
  penanda?: string | null;
  waktu?: string | null;
  signatureOk?: boolean;
  /** Paraf WD */
  parafOk?: boolean;
  parafOleh?: string | null;
  /** QR/TTD mengarah ke dokumen resmi, tetapi isi berkas diubah */
  manipulasi?: boolean;
  qrAsli?: boolean;
  pesan?: string;
  integritas: HasilIntegritas;
};

type SuratCekRow = {
  id: string;
  perihal: string;
  nomor_surat: string;
  jenis_surat: string;
  is_signed: boolean;
  file_arsip_checksum: string | null;
  file_arsip_key?: string | null;
  isi_teks_hash: string | null;
  isi_teks_canonical?: string | null;
  signed_pdf_checksum?: string | null;
  signed_pdf_base64?: string | null;
  kode_tracking?: string | null;
};

function normalizeNomor(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

/** Ambil token dari URL /verifikasi/{token} di teks atau byte PDF. */
function tokenFromPdfContent(rawText: string, buffer: Buffer): string | null {
  const fromText = rawText.match(/\/verifikasi\/([a-f0-9]{32,64})/i)?.[1];
  if (fromText) return fromText;
  const asLatin = buffer.toString("latin1");
  const fromBytes = asLatin.match(/\/verifikasi\/([a-f0-9]{32,64})/i)?.[1];
  return fromBytes ?? null;
}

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
  if (!row) {
    return {
      sigToken: null as string | null,
      penanda: null as string | null,
      waktu: null as string | null,
      signatureOk: false,
    };
  }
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

async function loadParafWd(admin: ReturnType<typeof createAdminClient>, suratId: string) {
  const { data: sig } = await admin
    .from("surat_signature")
    .select("penanda_nama, penanda_jabatan, is_valid, paraf_image")
    .eq("surat_id", suratId)
    .eq("tipe", "paraf")
    .order("signed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!sig) return { parafOk: false, parafOleh: null as string | null };
  const ok = Boolean(sig.is_valid && sig.paraf_image);
  const nama = [sig.penanda_jabatan, sig.penanda_nama].filter(Boolean).join(" · ") || null;
  return { parafOk: ok, parafOleh: nama };
}

async function loadSuratKeluarById(
  admin: ReturnType<typeof createAdminClient>,
  id: string,
  suratCols: string,
): Promise<SuratCekRow | null> {
  const { data } = await admin
    .from("surat")
    .select(suratCols)
    .eq("id", id)
    .eq("jenis_surat", "keluar")
    .is("deleted_at", null)
    .maybeSingle();
  return (data as unknown as SuratCekRow | null) ?? null;
}

function pickBestCandidate(candidates: SuratCekRow[], uploadedFileHash: string): {
  surat: SuratCekRow | null;
  matchedSignedPdf: boolean;
} {
  for (const c of candidates) {
    if (c.signed_pdf_checksum && c.signed_pdf_checksum === uploadedFileHash) {
      return { surat: c, matchedSignedPdf: true };
    }
  }
  for (const c of candidates) {
    if (c.signed_pdf_base64) {
      try {
        const signedBuf = Buffer.from(c.signed_pdf_base64, "base64");
        if (hashFileBuffer(signedBuf) === uploadedFileHash) {
          return { surat: c, matchedSignedPdf: true };
        }
      } catch {
        /* base64 rusak */
      }
    }
  }
  for (const c of candidates) {
    if (c.file_arsip_checksum && c.file_arsip_checksum === uploadedFileHash) {
      return { surat: c, matchedSignedPdf: false };
    }
  }
  if (candidates.length) {
    return { surat: candidates.find((c) => c.is_signed) ?? candidates[0]!, matchedSignedPdf: false };
  }
  return { surat: null, matchedSignedPdf: false };
}

/** Unggah PDF lalu bandingkan hash berkas dengan dokumen resmi yang diterbitkan. */
export async function cekDokumenUploadAction(formData: FormData): Promise<HasilCekDokumen> {
  const file = formData.get("berkas");
  const kode = String(formData.get("kode") ?? "")
    .trim()
    .toUpperCase();
  let token = String(formData.get("token") ?? "").trim();

  const emptyIntegritas = (uploadedFileHash: string | null, uploadedTextHash: string | null, textReadable: boolean) =>
    nilaiIntegritas({
      signed: false,
      expectedFileHash: null,
      expectedTextHash: null,
      uploadedFileHash,
      uploadedTextHash,
      textReadable,
    });

  const ip = await clientIp();
  try {
    assertRateLimit(`cek:${ip}`, {
      limit: 8,
      windowMs: 10 * 60 * 1000,
      message: "Terlalu banyak pemeriksaan. Coba lagi beberapa menit lagi.",
    });
    await assertTurnstile({
      token: formData.get("cf-turnstile-response"),
      action: "cek",
    });
  } catch (err) {
    return {
      found: false,
      pesan: err instanceof Error ? err.message : "Terlalu banyak permintaan.",
      integritas: emptyIntegritas(null, null, false),
    };
  }

  if (!(file instanceof File) || file.size === 0) {
    return {
      found: false,
      pesan: "Berkas PDF kosong.",
      integritas: emptyIntegritas(null, null, false),
    };
  }

  if (file.size > CEK_MAX_BYTES) {
    return {
      found: false,
      pesan: "Berkas terlalu besar (maks. 8 MB).",
      integritas: emptyIntegritas(null, null, false),
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length > CEK_MAX_BYTES) {
    return {
      found: false,
      pesan: "Berkas terlalu besar (maks. 8 MB).",
      integritas: emptyIntegritas(null, null, false),
    };
  }
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
    const looksPdf =
      (file.type || "").includes("pdf") || file.name.toLowerCase().endsWith(".pdf");
    if (looksPdf) {
      return {
        found: false,
        pesan: "Berkas bukan PDF yang valid.",
        integritas: emptyIntegritas(null, null, false),
      };
    }
  }
  const uploadedFileHash = hashFileBuffer(buffer);
  let uploadedTextHash: string | null = null;
  let textReadable = false;
  let rawText = "";
  const isPdf = (file.type || "").includes("pdf") || file.name.toLowerCase().endsWith(".pdf");

  // Layer teks cepat dulu (tanpa OCR) — cukup untuk PDF teks murni & pencarian token di teks
  if (isPdf) {
    try {
      const cepat = await extractCanonicalFromPdf(buffer, { ocr: false });
      if (cepat.rawLength > 20) {
        uploadedTextHash = cepat.textHash;
        textReadable = true;
        rawText = cepat.raw;
      }
    } catch {
      /* lanjut */
    }
  }

  // Token dari URL teks / byte PDF, lalu decode gambar QR
  if (!token) {
    token = tokenFromPdfContent(rawText, buffer) ?? "";
  }
  if (!token) {
    try {
      token = (await extractVerifyTokenFromPdf(buffer)) ?? "";
    } catch {
      token = "";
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
    "id, perihal, nomor_surat, jenis_surat, is_signed, file_arsip_checksum, file_arsip_key, isi_teks_hash, isi_teks_canonical, signed_pdf_checksum, signed_pdf_base64, kode_tracking";
  const suratSelectBasic =
    "id, perihal, nomor_surat, jenis_surat, is_signed, file_arsip_checksum, file_arsip_key, isi_teks_hash, isi_teks_canonical, signed_pdf_base64, kode_tracking";
  const probe = await admin.from("surat").select(suratSelectFull).limit(1);
  const hasSignedChecksumCol = !(
    probe.error && /signed_pdf_checksum|schema cache/i.test(probe.error.message)
  );
  const suratCols = hasSignedChecksumCol ? suratSelectFull : suratSelectBasic;

  // 1) Token QR Dekan — hanya surat keluar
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
      surat = await loadSuratKeluarById(admin, row.surat_id, suratCols);
    }
  }

  // 2) Kode pelacakan surat keluar (FT-K-…)
  if (!surat && kode) {
    if (kode.startsWith("FT-M-")) {
      return {
        found: false,
        pesan:
          "Kode FT-M adalah surat masuk. Halaman ini untuk mengecek surat keluar yang sudah diparaf WD dan ditandatangani Dekan. Lacak proses masuk di /lacak.",
        integritas: emptyIntegritas(uploadedFileHash, uploadedTextHash, textReadable),
      };
    }
    const { data } = await admin
      .from("surat")
      .select(suratCols)
      .eq("kode_tracking", kode)
      .eq("jenis_surat", "keluar")
      .is("deleted_at", null)
      .maybeSingle();
    surat = (data as unknown as SuratCekRow | null) ?? null;
  }

  // 3) Hash PDF bertanda atau berkas asli
  if (!surat && hasSignedChecksumCol) {
    const { data: bySigned } = await admin
      .from("surat")
      .select(suratCols)
      .eq("signed_pdf_checksum", uploadedFileHash)
      .eq("jenis_surat", "keluar")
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
      .eq("jenis_surat", "keluar")
      .is("deleted_at", null)
      .order("is_signed", { ascending: false })
      .limit(1)
      .maybeSingle();
    surat = (byAsli as unknown as SuratCekRow | null) ?? null;
  }

  // 4) Sidik teks (tahan kompresi / cetak-ulang ringan)
  if (!surat && uploadedTextHash && textReadable) {
    const { data: byText } = await admin
      .from("surat")
      .select(suratCols)
      .eq("isi_teks_hash", uploadedTextHash)
      .eq("jenis_surat", "keluar")
      .is("deleted_at", null)
      .order("is_signed", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(5);
    const picked = pickBestCandidate((byText as unknown as SuratCekRow[] | null) ?? [], uploadedFileHash);
    surat = picked.surat;
    matchedSignedPdf = picked.matchedSignedPdf;
  }

  // 5) Nomor surat dari teks mentah (bukan canonical lowercase)
  if (!surat && rawText) {
    const draft = parseSuratText(rawText);
    const nomorNorm = normalizeNomor(draft.nomorSurat);
    if (nomorNorm.length >= 5) {
      const { data: list } = await admin
        .from("surat")
        .select(suratCols)
        .eq("jenis_surat", "keluar")
        .eq("is_signed", true)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(60);
      const all = (list as unknown as SuratCekRow[] | null) ?? [];
      const candidates = all.filter((c) => {
        const n = normalizeNomor(c.nomor_surat || "");
        return n === nomorNorm || n.includes(nomorNorm) || nomorNorm.includes(n);
      });
      const picked = pickBestCandidate(candidates, uploadedFileHash);
      surat = picked.surat;
      matchedSignedPdf = picked.matchedSignedPdf;
    }
  }

  // 6) PDF bertanda tanpa checksum tersimpan — bandingkan hash ke signed_pdf_base64 terbaru
  if (!surat) {
    let q = admin
      .from("surat")
      .select(suratCols)
      .eq("jenis_surat", "keluar")
      .eq("is_signed", true)
      .is("deleted_at", null)
      .not("signed_pdf_base64", "is", null)
      .order("updated_at", { ascending: false })
      .limit(25);
    if (hasSignedChecksumCol) {
      q = q.is("signed_pdf_checksum", null);
    }
    const { data: orphans } = await q;
    for (const c of (orphans as unknown as SuratCekRow[] | null) ?? []) {
      if (!c.signed_pdf_base64) continue;
      try {
        if (hashFileBuffer(Buffer.from(c.signed_pdf_base64, "base64")) === uploadedFileHash) {
          surat = c;
          matchedSignedPdf = true;
          if (hasSignedChecksumCol) {
            await admin.from("surat").update({ signed_pdf_checksum: uploadedFileHash }).eq("id", c.id);
          }
          break;
        }
      } catch {
        /* skip */
      }
    }
  }

  if (!surat) {
    return {
      found: false,
      pesan:
        "Dokumen tidak dikenali. Unggah PDF bertanda, atau pindai QR pada surat.",
      integritas: emptyIntegritas(uploadedFileHash, uploadedTextHash, textReadable),
    };
  }

  if (surat.jenis_surat !== "keluar") {
    return {
      found: false,
      pesan: "Dokumen ini bukan surat keluar. Pengecekan keaslian hanya untuk surat keluar yang diterbitkan fakultas.",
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

  const paraf = await loadParafWd(admin, surat.id);

  if (
    !matchedSignedPdf &&
    surat.signed_pdf_checksum &&
    surat.signed_pdf_checksum === uploadedFileHash
  ) {
    matchedSignedPdf = true;
  }
  if (!matchedSignedPdf && surat.signed_pdf_base64) {
    try {
      if (hashFileBuffer(Buffer.from(surat.signed_pdf_base64, "base64")) === uploadedFileHash) {
        matchedSignedPdf = true;
        if (hasSignedChecksumCol && !surat.signed_pdf_checksum) {
          await admin.from("surat").update({ signed_pdf_checksum: uploadedFileHash }).eq("id", surat.id);
        }
      }
    } catch {
      /* ignore */
    }
  }

  // Hanya bandingkan hash PDF bertanda — tanpa tebak-tebakan OCR convert vs edit
  let expectedFile = matchedSignedPdf
    ? surat.signed_pdf_checksum ?? uploadedFileHash
    : surat.file_arsip_checksum;

  if (surat.signed_pdf_base64) {
    try {
      const officialFileHash = hashFileBuffer(Buffer.from(surat.signed_pdf_base64, "base64"));
      expectedFile = officialFileHash;
      if (uploadedFileHash === officialFileHash) {
        matchedSignedPdf = true;
      }
    } catch {
      /* pakai hash yang sudah ada */
    }
  }

  const isSigned = Boolean(surat.is_signed);
  const qrAsli = Boolean(sigToken && signatureOk);

  const integritas = nilaiIntegritas({
    signed: isSigned && signatureOk,
    expectedFileHash: expectedFile,
    expectedTextHash: surat.isi_teks_hash,
    uploadedFileHash,
    uploadedTextHash,
    textReadable,
  });

  const bukanSalinanAsli = Boolean(qrAsli && !integritas.fileCocok);

  const base = {
    found: true as const,
    perihal: surat.perihal,
    nomor: surat.nomor_surat,
    kodeTracking: surat.kode_tracking ?? null,
    token: sigToken,
    suratId: surat.id,
    penanda,
    waktu,
    signatureOk,
    parafOk: paraf.parafOk,
    parafOleh: paraf.parafOleh,
    qrAsli,
    manipulasi: bukanSalinanAsli,
  };

  if (isSigned && !signatureOk) {
    return {
      ...base,
      integritas: {
        ...integritas,
        tingkat: "teks_berubah",
        label: "Tanda tangan Dekan tidak valid",
        deskripsi: "Catatan tanda tangan rusak atau dicabut.",
      },
    };
  }

  if (isSigned && signatureOk && !paraf.parafOk) {
    return {
      ...base,
      integritas: {
        ...integritas,
        tingkat: "belum_ditandatangani",
        label: "TTD Dekan ada · paraf WD belum",
        deskripsi: "Surat keluar belum lengkap tanpa paraf Wakil Dekan.",
      },
    };
  }

  if (integritas.tingkat === "identik" && signatureOk && paraf.parafOk) {
    return {
      ...base,
      manipulasi: false,
      integritas: {
        ...integritas,
        label: "Sah — berkas asli murni",
        deskripsi:
          "Paraf WD dan tanda tangan Dekan valid. Berkas sama persis 100% dengan yang diterbitkan fakultas.",
      },
    };
  }

  return {
    ...base,
    integritas: {
      ...integritas,
      tingkat: "teks_berubah",
      label: "Tidak sah — bukan salinan asli",
      deskripsi:
        "QR/pengesahan dapat mengarah ke surat resmi, tetapi berkas yang diunggah bukan salinan 100% (convert, kompres, re-export, atau edit). Unduh PDF asli dari hasil pindai QR untuk bukti.",
    },
  };
}
