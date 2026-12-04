export type UsulanSortir = {
  arah: string | null;
  kategoriId: string | null;
  jenis: string;
  alasan: string;
};

type Kategori = { id: string; nama: string; kode: string | null };
type Templat = { id: string; nama: string; kategori_surat_id: string | null; perihal_default: string | null };

const TUJUAN: { id: string; pola: RegExp }[] = [
  { id: "rektor", pola: /\brektor/ },
  { id: "wd1", pola: /wakil dekan\s*(i|1)\b|wadek\s*1/ },
  { id: "wd2", pola: /wakil dekan\s*(ii|2)\b|wadek\s*2/ },
  { id: "wd3", pola: /wakil dekan\s*(iii|3)\b|wadek\s*3/ },
  { id: "kaprodi", pola: /\bkaprodi\b|ketua program/ },
  { id: "dekan", pola: /(?<!wakil )\bdekan\b/ },
];

const JENIS: { label: string; pola: RegExp }[] = [
  { label: "Perizinan", pola: /perizinan|\bizin\b|dispensasi/ },
  { label: "Pengajuan", pola: /pengajuan|permohonan|pengusulan/ },
  { label: "Penugasan", pola: /surat tugas|penugasan/ },
  { label: "Undangan", pola: /undangan|mengundang/ },
  { label: "Keterangan", pola: /keterangan/ },
];

const AKADEMIK = /dosen|mahasiswa|kuliah|nilai|skripsi|akademik|yudisium|\bkrs\b|\bkhs\b/;

/** Usulan awal. Keputusan akhir tetap di Tata Usaha. */
export function usulkanSortir(input: {
  perihal: string;
  ringkasan?: string | null;
  asal?: string | null;
  arahUsulan?: string | null;
  keperluan?: string | null;
  kategori: Kategori[];
  templat: Templat[];
}): UsulanSortir {
  const teks = `${input.perihal} ${input.ringkasan ?? ""} ${input.asal ?? ""}`.toLowerCase();
  const arah = arahDariUsulan(input.arahUsulan) || TUJUAN.find((row) => row.pola.test(teks))?.id || null;
  const jenis = labelKeperluan(input.keperluan) || JENIS.find((row) => row.pola.test(teks))?.label || "Umum";
  const kategoriId = pilihKategori(teks, jenis, input.kategori, input.templat);

  const tujuanTeks = arah ? labelTujuan(arah) : "tujuan belum tertulis";
  const kategoriNama = input.kategori.find((row) => row.id === kategoriId)?.nama;
  const alasan = kategoriNama
    ? `Usulan ${jenis}, kategori ${kategoriNama}, ${tujuanTeks}. Periksa sebelum disahkan.`
    : `Usulan ${jenis}, ${tujuanTeks}. Pilih kategori yang sesuai.`;

  return { arah, kategoriId, jenis, alasan };
}

function pilihKategori(teks: string, jenis: string, kategori: Kategori[], templat: Templat[]) {
  const templatCocok = templat.find((row) => {
    const nama = `${row.nama} ${row.perihal_default ?? ""}`.toLowerCase();
    return nama.includes(jenis.toLowerCase()) || kataSama(teks, nama);
  });
  if (templatCocok?.kategori_surat_id) return templatCocok.kategori_surat_id;

  const langsung = kategori.find((row) => teks.includes(row.nama.toLowerCase()));
  if (langsung) return langsung.id;

  if (AKADEMIK.test(teks)) {
    const akademik = kategori.find((row) => /akademik|akd/i.test(`${row.nama} ${row.kode ?? ""}`));
    if (akademik) return akademik.id;
  }

  return kategori.find((row) => /umum/i.test(`${row.nama} ${row.kode ?? ""}`))?.id ?? kategori[0]?.id ?? null;
}

function kataSama(teks: string, nama: string) {
  const kata = nama.split(/[^a-z0-9]+/).filter((bagian) => bagian.length > 4);
  return kata.some((bagian) => teks.includes(bagian));
}

function labelTujuan(id: string) {
  if (id === "rektor") return "ditujukan ke Rektor";
  if (id === "dekan") return "ditujukan ke Dekan";
  if (id === "kaprodi") return "ditujukan ke Kaprodi";
  if (id === "wd1") return "ditujukan ke Wakil Dekan I";
  if (id === "wd2") return "ditujukan ke Wakil Dekan II";
  if (id === "wd3") return "ditujukan ke Wakil Dekan III";
  if (id === "tu") return "ditujukan ke Tata Usaha";
  return "tujuan belum tertulis";
}

function arahDariUsulan(value: string | null | undefined) {
  return value && ["dekan", "rektor", "wd1", "wd2", "wd3", "kaprodi", "tu"].includes(value) ? value : null;
}

function labelKeperluan(value: string | null | undefined) {
  switch (value) {
    case "pengajuan":
      return "Pengajuan";
    case "perizinan":
      return "Perizinan";
    case "undangan":
      return "Undangan";
    case "keterangan":
      return "Keterangan";
    case "lainnya":
      return "Lainnya";
    default:
      return null;
  }
}
