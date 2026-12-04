"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  canonicalizeText,
  nilaiIntegritas,
  textSimilarity,
  type HasilIntegritas,
} from "@/lib/dokumen-integritas";
import {
  extractCanonicalFromPdf,
  hashFileBuffer,
  pdfPageVisualHash,
  visualHashDistance,
} from "@/lib/dokumen-pdf-text";
import { computeSignatureHash, type SignPayload } from "@/lib/sign";
import { extractVerifyTokenFromPdf } from "@/lib/pdf-qr-token";
import { parseSuratText } from "@/lib/surat-extract";
import { readStoredFile } from "@/lib/storage";
import type { SuratSignatureRow } from "@/lib/types";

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

/** Unggah PDF lalu bandingkan hash berkas + hash teks dengan dokumen saat TTD. */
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

  // Bandingkan dengan dokumen resmi yang diterbitkan (PDF bertanda)
  let expectedFile = matchedSignedPdf
    ? surat.signed_pdf_checksum ?? uploadedFileHash
    : surat.file_arsip_checksum;
  let expectedText = surat.isi_teks_hash;
  let expectedCanonical = surat.isi_teks_canonical
    ? canonicalizeText(surat.isi_teks_canonical)
    : "";
  let uploadedCanonical = rawText ? canonicalizeText(rawText) : "";

  if (surat.signed_pdf_base64) {
    try {
      const official = Buffer.from(surat.signed_pdf_base64, "base64");
      const officialFileHash = hashFileBuffer(official);
      expectedFile = officialFileHash;
      if (uploadedFileHash === officialFileHash) {
        matchedSignedPdf = true;
      }
    } catch {
      /* pakai hash yang sudah ada */
    }
  }

  // Belum bit-identik: siapkan teks resmi + pilih sidik upload yang paling mirip
  // (layer teks hasil convert sering lebih stabil daripada OCR ulang halaman).
  if (!matchedSignedPdf && isPdf) {
    if (!expectedText || !expectedCanonical) {
      try {
        let resmiBuf: Buffer | null = null;
        if (surat.file_arsip_key) {
          resmiBuf = await readStoredFile(surat.file_arsip_key);
        } else if (surat.signed_pdf_base64) {
          resmiBuf = Buffer.from(surat.signed_pdf_base64, "base64");
        }
        if (resmiBuf) {
          const resmi = await extractCanonicalFromPdf(resmiBuf, { ocr: true });
          if (resmi.rawLength > 20) {
            expectedText = resmi.textHash;
            expectedCanonical = resmi.canonical;
            if (surat.file_arsip_key) {
              await admin
                .from("surat")
                .update({
                  isi_teks_hash: resmi.textHash,
                  isi_teks_canonical: resmi.canonical.slice(0, 200_000),
                })
                .eq("id", surat.id);
            }
          }
        }
      } catch {
        /* tetap tanpa expectedText */
      }
    }

    try {
      const layer = await extractCanonicalFromPdf(buffer, { ocr: false });
      const ocrUpload = await extractCanonicalFromPdf(buffer, { ocr: "force" });
      const candidates = [layer, ocrUpload].filter((c) => c.rawLength > 20);
      if (candidates.length && expectedCanonical) {
        let best = candidates[0]!;
        let bestSim = textSimilarity(expectedCanonical, best.canonical);
        for (let i = 1; i < candidates.length; i++) {
          const c = candidates[i]!;
          const s = textSimilarity(expectedCanonical, c.canonical);
          if (s > bestSim) {
            best = c;
            bestSim = s;
          }
        }
        uploadedTextHash = best.textHash;
        textReadable = true;
        rawText = best.raw || rawText;
        uploadedCanonical = best.canonical;
      } else if (ocrUpload.rawLength > 20) {
        uploadedTextHash = ocrUpload.textHash;
        textReadable = true;
        rawText = ocrUpload.raw || rawText;
        uploadedCanonical = ocrUpload.canonical;
      } else if (layer.rawLength > 20) {
        uploadedTextHash = layer.textHash;
        textReadable = true;
        rawText = layer.raw || rawText;
        uploadedCanonical = layer.canonical;
      }
    } catch {
      /* biarkan */
    }
  }

  const isSigned = Boolean(surat.is_signed);
  const qrAsli = Boolean(sigToken && signatureOk);

  // Sidik visual vs PDF bertanda (bukan berkas pra-TTD) agar QR/paraf tidak dianggap “beda besar”
  let visualDistance: number | null = null;
  if (!matchedSignedPdf && isPdf && surat.signed_pdf_base64) {
    try {
      const uploadVisual = await pdfPageVisualHash(buffer);
      const resmiVisual = await pdfPageVisualHash(Buffer.from(surat.signed_pdf_base64, "base64"));
      if (uploadVisual !== null && resmiVisual !== null) {
        visualDistance = visualHashDistance(uploadVisual, resmiVisual);
      }
    } catch {
      visualDistance = null;
    }
  }

  const integritas = nilaiIntegritas({
    signed: isSigned && signatureOk,
    expectedFileHash: expectedFile,
    expectedTextHash: expectedText,
    uploadedFileHash,
    uploadedTextHash,
    textReadable,
    expectedCanonical,
    uploadedCanonical,
    visualDistance,
  });

  const manipulasi = qrAsli && !integritas.fileCocok && integritas.teksCocok === false;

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
    manipulasi,
  };

  if (manipulasi) {
    return {
      ...base,
      integritas: {
        ...integritas,
        tingkat: "teks_berubah",
        label: "Tidak sah — isi teks berbeda",
        deskripsi:
          "QR mengarah ke surat resmi, tetapi isi teks berbeda jauh dari dokumen asli (bukan sekadar convert). Berkas tidak valid sebagai bukti keabsahan.",
      },
    };
  }

  if (isSigned && signatureOk && !integritas.fileCocok && integritas.teksCocok === null) {
    return {
      ...base,
      integritas: {
        ...integritas,
        tingkat: "tidak_terbaca",
        label: "TTD sah · teks belum terbaca",
        deskripsi:
          "Tanda tangan Dekan valid, tetapi isi berkas belum bisa dibaca untuk dibandingkan. Unggah ulang PDF yang lebih jelas atau buka dokumen asli lewat pindai QR.",
      },
    };
  }

  const sah =
    isSigned &&
    signatureOk &&
    paraf.parafOk &&
    (integritas.tingkat === "identik" || integritas.tingkat === "teks_sah");

  return {
    ...base,
    integritas:
      isSigned && !signatureOk
        ? {
            ...integritas,
            tingkat: "teks_berubah",
            label: "Tanda tangan Dekan tidak valid",
            deskripsi: "Catatan tanda tangan rusak atau dicabut.",
          }
        : isSigned && signatureOk && !paraf.parafOk
          ? {
              ...integritas,
              tingkat: "belum_ditandatangani",
              label: "TTD Dekan ada · paraf WD belum",
              deskripsi: "Surat keluar belum lengkap tanpa paraf Wakil Dekan.",
            }
          : sah
            ? {
                ...integritas,
                label:
                  integritas.tingkat === "identik"
                    ? "Sah — berkas asli murni"
                    : "Sah — isi sama, bukan berkas murni",
                deskripsi:
                  "Paraf WD dan tanda tangan Dekan valid. " +
                  (integritas.tingkat === "identik"
                    ? "Berkas sama persis 100% dengan yang diterbitkan fakultas."
                    : "Isi teks sama, tetapi berkas bukan salinan murni (misalnya convert/kompres/re-export). Untuk bukti paling kuat, unduh PDF asli dari hasil pindai QR."),
              }
            : integritas,
  };
}
