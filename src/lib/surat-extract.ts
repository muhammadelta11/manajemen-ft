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

const SKIP = /^(nomor|no\.?|lampiran|perihal|hal|yth\.?|kepada|dari|tanggal|dengan hormat)\b/i;

/** Ambil nomor, tanggal, perihal, dan asal dari teks surat (hasil PDF atau OCR). */
export function parseSuratText(raw: string): SuratDraft {
  const text = raw.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const flat = text.replace(/\s+/g, " ");

  const nomor = clean(
    pick(text, "nomor") || pick(text, "no") || find(/nomor\s*[:.]?\s*([A-Z0-9][A-Z0-9./-]{2,40})/i, flat),
    60,
  );
  const perihal = clean(pick(text, "perihal") || pick(text, "hal"), 160);
  const dari = clean(pick(text, "dari"), 120);
  const tanggalSurat = toIso(flat);
  const ringkasan = clean(afterHormat(text), 280);
  const asalTujuan = dari || letterhead(text);

  const found = [nomor, perihal, asalTujuan, tanggalSurat].filter(Boolean).length;
  const catatan =
    found === 0
      ? "Berkas terbaca, tetapi pola surat tidak dikenali. Isi data secara manual."
      : "Data diisi dari berkas. Periksa lagi sebelum menyimpan.";

  return { nomorSurat: nomor, tanggalSurat, asalTujuan, perihal, ringkasan, catatan };
}

function pick(text: string, label: string) {
  const re = new RegExp(
    `(?:^|\\n)\\s*${label}\\.?\\s*[:.]\\s*([^\\n]+)`,
    "i",
  );
  return re.exec(text)?.[1]?.trim() ?? "";
}

function find(re: RegExp, text: string) {
  return re.exec(text)?.[1]?.trim() ?? "";
}

function clean(value: string, max: number) {
  return value.replace(/\s+/g, " ").replace(/[|]/g, "").trim().slice(0, max);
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

function letterhead(text: string) {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 6 && !SKIP.test(l) && !/\d{1,2}\s+(januari|februari)/i.test(l));
  return clean(lines[0] ?? "", 120);
}
