export type TingkatKeaslian =
  | "identik"
  | "teks_sah"
  | "teks_berubah"
  | "tidak_terbaca"
  | "belum_ditandatangani";

export type HasilIntegritas = {
  tingkat: TingkatKeaslian;
  label: string;
  deskripsi: string;
  fileCocok: boolean;
  teksCocok: boolean | null;
  teksHash: string | null;
  fileHash: string | null;
};

export type QrLayout = {
  /** 0 = halaman pertama, -1 = terakhir */
  page: number;
  /** persentase dari kiri (0–100) */
  xPct: number;
  /** persentase dari atas (0–100) */
  yPct: number;
  /** lebar tanda = sizePct% dari lebar halaman (tinggi QR = sama; paraf mengikuti rasio gambar) */
  sizePct: number;
};

export const DEFAULT_QR_LAYOUT: QrLayout = {
  page: -1,
  xPct: 72,
  yPct: 78,
  sizePct: 14,
};

export const DEFAULT_PARAF_LAYOUT: QrLayout = {
  page: -1,
  xPct: 55,
  yPct: 72,
  sizePct: 18,
};

/** Rapikan teks agar tahan perbedaan spasi/baris/kompresi ringan. */
export function canonicalizeText(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/\u00a0/g, " ")
    .toLowerCase()
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[^\p{L}\p{N}\s./:-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseQrLayout(raw: unknown): QrLayout {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_QR_LAYOUT };
  const o = raw as Record<string, unknown>;
  const page = Number(o.page);
  const xPct = Number(o.xPct);
  const yPct = Number(o.yPct);
  const sizePct = Number(o.sizePct);
  return {
    page: Number.isFinite(page) ? Math.trunc(page) : DEFAULT_QR_LAYOUT.page,
    xPct: clamp(Number.isFinite(xPct) ? xPct : DEFAULT_QR_LAYOUT.xPct, 0, 90),
    yPct: clamp(Number.isFinite(yPct) ? yPct : DEFAULT_QR_LAYOUT.yPct, 0, 90),
    sizePct: clamp(Number.isFinite(sizePct) ? sizePct : DEFAULT_QR_LAYOUT.sizePct, 6, 36),
  };
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function nilaiIntegritas(input: {
  signed: boolean;
  expectedFileHash: string | null;
  expectedTextHash: string | null;
  uploadedFileHash: string | null;
  uploadedTextHash: string | null;
  textReadable: boolean;
}): HasilIntegritas {
  if (!input.signed) {
    return {
      tingkat: "belum_ditandatangani",
      label: "Belum ditandatangani",
      deskripsi: "Dokumen belum disahkan Dekan secara digital.",
      fileCocok: false,
      teksCocok: null,
      teksHash: input.uploadedTextHash,
      fileHash: input.uploadedFileHash,
    };
  }

  const fileCocok = Boolean(
    input.expectedFileHash &&
      input.uploadedFileHash &&
      input.expectedFileHash === input.uploadedFileHash,
  );

  if (fileCocok) {
    return {
      tingkat: "identik",
      label: "Sah — berkas asli murni",
      deskripsi: "Berkas sama persis 100% dengan dokumen yang diterbitkan fakultas.",
      fileCocok: true,
      teksCocok: true,
      teksHash: input.uploadedTextHash,
      fileHash: input.uploadedFileHash,
    };
  }

  if (!input.textReadable || !input.expectedTextHash || !input.uploadedTextHash) {
    return {
      tingkat: "tidak_terbaca",
      label: "Teks tidak terbaca",
      deskripsi:
        "Berkas tidak sama dengan asli dan teks/OCR tidak bisa dibandingkan. Unggah PDF yang sama atau pindai QR.",
      fileCocok: false,
      teksCocok: null,
      teksHash: input.uploadedTextHash,
      fileHash: input.uploadedFileHash,
    };
  }

  if (input.expectedTextHash === input.uploadedTextHash) {
    return {
      tingkat: "teks_sah",
      label: "Sah — isi sama, bukan berkas murni",
      deskripsi:
        "Isi teks sama dengan dokumen resmi, tetapi berkasnya bukan salinan murni 100% (misalnya hasil convert, kompres, atau re-export). Untuk bukti paling kuat, unduh PDF asli dari hasil pindai QR.",
      fileCocok: false,
      teksCocok: true,
      teksHash: input.uploadedTextHash,
      fileHash: input.uploadedFileHash,
    };
  }

  return {
    tingkat: "teks_berubah",
    label: "Tidak sah — sidik teks berbeda",
    deskripsi:
      "Sidik teks tidak cocok dengan dokumen asli fakultas. Ini bisa karena isi diubah, atau karena berkas pernah di-convert/re-export sehingga struktur teks berubah. Gunakan PDF asli dari fakultas.",
    fileCocok: false,
    teksCocok: false,
    teksHash: input.uploadedTextHash,
    fileHash: input.uploadedFileHash,
  };
}
