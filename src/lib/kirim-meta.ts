export const PEMOHON_JENIS = [
  { id: "mahasiswa", label: "Mahasiswa" },
  { id: "dosen", label: "Dosen / tendik" },
  { id: "eksternal", label: "Orang luar / instansi" },
] as const;

export const KEPERLUAN_SURAT = [
  { id: "pengajuan", label: "Pengajuan", biasanyaPerluBalasan: true },
  { id: "perizinan", label: "Perizinan (izin magang, cuti, dll.)", biasanyaPerluBalasan: true },
  { id: "undangan", label: "Undangan", biasanyaPerluBalasan: false },
  { id: "keterangan", label: "Surat keterangan", biasanyaPerluBalasan: true },
  { id: "lainnya", label: "Lainnya", biasanyaPerluBalasan: false },
] as const;

export type PemohonJenis = (typeof PEMOHON_JENIS)[number]["id"];
export type KeperluanSurat = (typeof KEPERLUAN_SURAT)[number]["id"];

export function pemohonJenisLabel(id: string | null | undefined) {
  return PEMOHON_JENIS.find((row) => row.id === id)?.label ?? "Tidak diketahui";
}

export function keperluanLabel(id: string | null | undefined) {
  return KEPERLUAN_SURAT.find((row) => row.id === id)?.label ?? "Umum";
}

/** Keperluan yang biasanya berujung surat keluar balasan (izin magang, keterangan, dll.). */
export function keperluanBiasanyaPerluBalasan(id: string | null | undefined) {
  return KEPERLUAN_SURAT.find((row) => row.id === id)?.biasanyaPerluBalasan ?? false;
}

export function parsePemohonJenis(value: string): PemohonJenis | null {
  return PEMOHON_JENIS.find((row) => row.id === value)?.id ?? null;
}

export function parseKeperluan(value: string): KeperluanSurat | null {
  return KEPERLUAN_SURAT.find((row) => row.id === value)?.id ?? null;
}

/** Usulan rak dari teks bebas “ditujukan ke”. Keputusan akhir tetap di TU. */
export function usulkanArahDariTujuan(teks: string | null | undefined) {
  const value = (teks ?? "").toLowerCase();
  if (!value) return null;
  if (/\brektor/.test(value)) return "rektor";
  if (/wakil dekan\s*(i|1)\b|wadek\s*1/.test(value)) return "wd1";
  if (/wakil dekan\s*(ii|2)\b|wadek\s*2/.test(value)) return "wd2";
  if (/wakil dekan\s*(iii|3)\b|wadek\s*3/.test(value)) return "wd3";
  if (/\bkaprodi\b|ketua program/.test(value)) return "kaprodi";
  if (/(?<!wakil )\bdekan\b/.test(value)) return "dekan";
  if (/\btata usaha\b|\btu\b/.test(value)) return "tu";
  return null;
}
