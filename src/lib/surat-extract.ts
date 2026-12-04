export type SuratDraft = {
  nomorSurat: string;
  tanggalSurat: string;
  asalTujuan: string;
  perihal: string;
  ringkasan: string;
  catatan: string;
};

const MONTH: Record<string, string> = {
  januari: "01",
  februari: "02",
  maret: "03",
  april: "04",
  mei: "05",
  juni: "06",
  juli: "07",
  agustus: "08",
  september: "09",
  oktober: "10",
  november: "11",
  desember: "12",
};

const SKIP =
  /^(nomor|no\.?|lampiran|perihal|hal|yth\.?|kepada|dari|tanggal|dengan hormat|universitas|fakultas|yayasan|kampus)\b/i;

const JUDUL_SURAT =
  /^(SURAT(?:\s+[A-ZÀ-Ü][A-ZÀ-Üa-zà-ü/()-]*){1,12})$/;

/** Ambil nomor, tanggal, perihal, dan asal/tujuan dari teks surat (PDF teks atau OCR). */
export function parseSuratText(raw: string): SuratDraft {
  const text = normalize(raw);
  const flat = text.replace(/\s+/g, " ");

  const nomor = clean(
    pick(text, "nomor") ||
      pick(text, "no") ||
      find(/nomor\s*[:.]?\s*([A-Z0-9][A-Z0-9./\-]{3,60})/i, flat) ||
      find(/\b(\d{1,4}\s*\/\s*[A-Z0-9.]+\/[A-Z0-9.]+\/[A-Z0-9IVXivx]{1,8}\/\d{4})\b/i, flat),
    80,
  );

  let perihal = clean(pick(text, "perihal") || pick(text, "hal") || pick(text, "tentang"), 180);
  if (!perihal) perihal = clean(judulSurat(text), 180);

  const kepada =
    clean(pick(text, "kepada yth") || pick(text, "kepada") || pick(text, "yth"), 140) ||
    ythBlock(text);
  const dari = clean(pick(text, "dari"), 120);
  const namaOrang = clean(pick(text, "nama"), 120);
  const tanggalSurat = toIso(flat);
  const ringkasan = clean(afterHormat(text) || afterMenerangkan(text), 280);

  // Keluar: tujuan; masuk: asal. Ambil yang paling relevan.
  const asalTujuan = kepada || dari || namaOrang || letterhead(text);

  const found = [nomor, perihal, asalTujuan, tanggalSurat].filter(Boolean).length;
  const catatan =
    found === 0
      ? "Berkas terbaca, tetapi pola surat tidak dikenali. Isi data secara manual."
      : found < 3
        ? "Sebagian data terbaca (OCR/PDF). Periksa nomor, perihal, dan tanggal sebelum menyimpan."
        : "Data diisi dari berkas. Periksa lagi sebelum menyimpan.";

  return { nomorSurat: nomor, tanggalSurat, asalTujuan, perihal, ringkasan, catatan };
}

function normalize(raw: string) {
  return raw
    .replace(/\r/g, "")
    .replace(/[|']/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function pick(text: string, label: string) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const re = new RegExp(`(?:^|\\n)\\s*${escaped}\\.?\\s*[:.]\\s*([^\\n]+)`, "i");
  return re.exec(text)?.[1]?.trim() ?? "";
}

function find(re: RegExp, text: string) {
  return re.exec(text)?.[1]?.trim() ?? "";
}

function clean(value: string, max: number) {
  return value
    .replace(/\s+/g, " ")
    .replace(/^[:.\-\s]+/, "")
    .trim()
    .slice(0, max);
}

function toIso(text: string) {
  const named = text.match(
    /(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\s+(\d{4})/i,
  );
  if (named) {
    const month = MONTH[named[2].toLowerCase()];
    return `${named[3]}-${month}-${named[1].padStart(2, "0")}`;
  }
  const numeric = text.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (numeric) {
    return `${numeric[3]}-${numeric[2].padStart(2, "0")}-${numeric[1].padStart(2, "0")}`;
  }
  return "";
}

function afterHormat(text: string) {
  const idx = text.toLowerCase().search(/dengan hormat/);
  if (idx < 0) return "";
  return text.slice(idx).split("\n").slice(0, 4).join(" ");
}

function afterMenerangkan(text: string) {
  const idx = text.toLowerCase().search(/menerangkan bahwa/);
  if (idx < 0) return "";
  return text.slice(idx).split("\n").slice(0, 5).join(" ");
}

/** Judul formal kampus: baris "SURAT …" tanpa label Perihal. */
function judulSurat(text: string) {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    const upper = line.toUpperCase();
    if (/^SURAT\b/.test(upper) && upper.length >= 12 && upper.length <= 120) {
      if (/NOMOR|DEKAN|UNIVERSITAS|FAKULTAS TEKNIK$/.test(upper) && !/^SURAT\s+/.test(upper)) {
        continue;
      }
      if (JUDUL_SURAT.test(upper) || /^SURAT\s+(KETERANGAN|TUGAS|KEPUTUSAN|EDARAN|UNDANGAN|REKOMENDASI|PERMOHONAN)\b/.test(upper)) {
        return line;
      }
    }
  }
  // OCR sering pecah judul jadi 2 baris
  for (let i = 0; i < lines.length - 1; i++) {
    const joined = `${lines[i]} ${lines[i + 1]}`.replace(/\s+/g, " ").trim();
    const upper = joined.toUpperCase();
    if (/^SURAT\s+(KETERANGAN|TUGAS|KEPUTUSAN|EDARAN|UNDANGAN)\b/.test(upper) && upper.length <= 140) {
      return joined;
    }
  }
  return "";
}

function ythBlock(text: string) {
  const m = text.match(/(?:kepada\s+)?yth\.?\s*[:.]?\s*\n?\s*([^\n]+)/i);
  return m?.[1]?.trim() ?? "";
}

function letterhead(text: string) {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 6 && !SKIP.test(l) && !/\d{1,2}\s+(januari|februari)/i.test(l));
  return clean(lines[0] ?? "", 120);
}
