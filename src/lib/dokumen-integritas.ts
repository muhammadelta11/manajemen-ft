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

/**
 * Kemiripan isi (Dice token) setelah canonicalize.
 * Dipakai agar noise OCR/convert tidak langsung dianggap manipulasi besar.
 */
export function textSimilarity(a: string, b: string): number {
  const left = a.trim();
  const right = b.trim();
  if (!left && !right) return 1;
  if (!left || !right) return 0;

  const lenRatio = Math.min(left.length, right.length) / Math.max(left.length, right.length);
  if (lenRatio < 0.72) return 0;

  const ta = new Set(left.split(/\s+/).filter((t) => t.length > 1));
  const tb = new Set(right.split(/\s+/).filter((t) => t.length > 1));
  if (!ta.size && !tb.size) return lenRatio;
  if (!ta.size || !tb.size) return 0;

  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter += 1;
  return (2 * inter) / (ta.size + tb.size);
}

/** Ambang kemiripan token untuk jalur convert/OCR. */
export const TEXT_SIMILARITY_OK = 0.84;

function significantTokens(s: string): Set<string> {
  return new Set(s.split(/\s+/).filter((t) => t.length >= 4));
}

/** Token signifikan yang hanya muncul di salah satu sisi. */
export function exclusiveSignificantCount(a: string, b: string): number {
  const ta = significantTokens(a);
  const tb = significantTokens(b);
  let n = 0;
  for (const t of ta) if (!tb.has(t)) n += 1;
  for (const t of tb) if (!ta.has(t)) n += 1;
  return n;
}

/**
 * Pasangan kata mirip (jarak 1–3) di sisi eksklusif —
 * tipikal edit beberapa huruf setelah convert (bukan noise OCR massal).
 */
export function nearWordEditCount(a: string, b: string): number {
  const ta = significantTokens(a);
  const tb = significantTokens(b);
  const onlyA = [...ta].filter((t) => !tb.has(t));
  const onlyB = [...tb].filter((t) => !ta.has(t));
  if (!onlyA.length || !onlyB.length) return 0;

  let paired = 0;
  const used = new Set<number>();
  for (const x of onlyA) {
    let best = 99;
    let bestJ = -1;
    for (let j = 0; j < onlyB.length; j++) {
      if (used.has(j)) continue;
      const y = onlyB[j]!;
      if (Math.abs(x.length - y.length) > 2) continue;
      const d = boundedEditDistance(x, y, 4);
      if (d >= 1 && d < best) {
        best = d;
        bestJ = j;
      }
    }
    if (bestJ >= 0 && best <= 3) {
      paired += 1;
      used.add(bestJ);
    }
  }
  return paired;
}

export function charSimilarity(a: string, b: string): number {
  const left = a.trim();
  const right = b.trim();
  if (!left && !right) return 1;
  if (!left || !right) return 0;
  const maxLen = Math.max(left.length, right.length);
  const dist = boundedEditDistance(left, right, Math.min(80, Math.ceil(maxLen * 0.2)));
  if (dist > Math.min(80, Math.ceil(maxLen * 0.2))) {
    return Math.max(0, 1 - (dist + 1) / maxLen);
  }
  return Math.max(0, 1 - dist / maxLen);
}

/**
 * Jarak edit terbatas — untuk membedakan ubahan kecil (mis. titik)
 * dari noise convert yang biasanya banyak perbedaannya.
 */
export function boundedEditDistance(a: string, b: string, maxDist = 12): number {
  if (a === b) return 0;
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > maxDist) return maxDist + 1;

  const prev = new Array<number>(m + 1);
  const cur = new Array<number>(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;

  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    let rowMin = cur[0]!;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= m; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const v = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= m; j++) prev[j] = cur[j]!;
  }
  return prev[m] ?? maxDist + 1;
}

export function nilaiIntegritas(input: {
  signed: boolean;
  expectedFileHash: string | null;
  expectedTextHash: string | null;
  uploadedFileHash: string | null;
  uploadedTextHash: string | null;
  textReadable: boolean;
  /** Teks resmi (canonical) — untuk fuzzy match setelah convert/OCR */
  expectedCanonical?: string | null;
  uploadedCanonical?: string | null;
  /**
   * Jarak hash visual halaman (0 = sama).
   * Kecil = ubahan tipis (titik); besar = re-render convert.
   */
  visualDistance?: number | null;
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

  const visual = input.visualDistance ?? null;
  const visualTiny = visual !== null && visual > 0 && visual <= 14;
  const visualRerender = visual !== null && visual >= 36;

  // Ubahan visual kecil (titik dll) — OCR sering melewatkan, hash gambar menangkapnya
  if (visualTiny) {
    return {
      tingkat: "teks_berubah",
      label: "Tidak sah — ada perubahan pada dokumen",
      deskripsi:
        "Terdeteksi perbedaan visual kecil dibanding dokumen asli (misalnya penambahan titik/karakter). Berkas tidak dianggap salinan sah.",
      fileCocok: false,
      teksCocok: false,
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

  const expectedCanon = (input.expectedCanonical ?? "").trim();
  const uploadedCanon = (input.uploadedCanonical ?? "").trim();
  if (expectedCanon && uploadedCanon) {
    const lenRatio =
      Math.min(expectedCanon.length, uploadedCanon.length) /
      Math.max(expectedCanon.length, uploadedCanon.length);
    const dist = boundedEditDistance(expectedCanon, uploadedCanon, 28);
    const sim = textSimilarity(expectedCanon, uploadedCanon);
    const exclusive = exclusiveSignificantCount(expectedCanon, uploadedCanon);
    const nearEdits = nearWordEditCount(expectedCanon, uploadedCanon);
    const chars = charSimilarity(expectedCanon, uploadedCanon);

    // Ubahan kecil / beberapa huruf — termasuk setelah convert (bukan noise OCR massal)
    if (dist >= 1 && dist <= 24) {
      return {
        tingkat: "teks_berubah",
        label: "Tidak sah — ada perubahan teks",
        deskripsi:
          "Ditemukan perbedaan pada isi teks dibanding dokumen asli (misalnya ubahan huruf/kata). Berkas tidak dianggap salinan sah.",
        fileCocok: false,
        teksCocok: false,
        teksHash: input.uploadedTextHash,
        fileHash: input.uploadedFileHash,
      };
    }

    // Sedikit kata diganti/diedit (1–5 pasangan mirip) → manipulasi, bukan convert murni
    if (nearEdits >= 1 && nearEdits <= 5 && exclusive <= 12 && lenRatio >= 0.88) {
      return {
        tingkat: "teks_berubah",
        label: "Tidak sah — ada perubahan teks",
        deskripsi:
          "Terdeteksi ubahan pada kata/huruf dibanding dokumen resmi (sering terjadi setelah convert lalu diedit). Berkas tidak dianggap salinan sah.",
        fileCocok: false,
        teksCocok: false,
        teksHash: input.uploadedTextHash,
        fileHash: input.uploadedFileHash,
      };
    }

    // Beberapa token berbeda tanpa pasangan mirip = ganti kata
    if (exclusive >= 1 && exclusive <= 6 && lenRatio >= 0.9 && chars < 0.995) {
      return {
        tingkat: "teks_berubah",
        label: "Tidak sah — ada perubahan teks",
        deskripsi:
          "Sebagian kata berbeda dari dokumen resmi. Berkas tidak dianggap salinan sah.",
        fileCocok: false,
        teksCocok: false,
        teksHash: input.uploadedTextHash,
        fileHash: input.uploadedFileHash,
      };
    }

    // Convert/re-render: banyak noise OCR ATAU hampir identik di level karakter
    const convertNoise =
      (exclusive > 6 || nearEdits > 5 || chars >= 0.97) &&
      sim >= TEXT_SIMILARITY_OK &&
      (visualRerender || visual === null);

    if (convertNoise) {
      return {
        tingkat: "teks_sah",
        label: "Sah — isi sama, bukan berkas murni",
        deskripsi:
          "Isi dokumen masih sama dengan resmi, tetapi berkas bukan salinan murni 100% (umum pada hasil convert/re-export/OCR). Untuk bukti paling kuat, unduh PDF asli dari hasil pindai QR.",
        fileCocok: false,
        teksCocok: true,
        teksHash: input.uploadedTextHash,
        fileHash: input.uploadedFileHash,
      };
    }
  }

  return {
    tingkat: "teks_berubah",
    label: "Tidak sah — isi teks berbeda",
    deskripsi:
      "Isi teks berbeda dari dokumen asli fakultas. Gunakan PDF asli dari hasil pindai QR.",
    fileCocok: false,
    teksCocok: false,
    teksHash: input.uploadedTextHash,
    fileHash: input.uploadedFileHash,
  };
}
