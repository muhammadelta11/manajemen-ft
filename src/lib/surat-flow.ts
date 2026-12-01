/**
 * Mesin status surat berjenjang (pure, aman diimpor di client & server).
 *
 * Surat masuk : menunggu_dekan → di_wd → kembali_tu → selesai → arsip
 * Surat keluar: draf → verifikasi_wd → (revisi ⇄) → pengesahan_dekan → terbit → arsip
 */

export type SuratStatus =
  | "menunggu_dekan"
  | "di_wd"
  | "kembali_tu"
  | "draf"
  | "verifikasi_wd"
  | "revisi"
  | "pengesahan_dekan"
  | "terbit"
  | "selesai"
  | "arsip"
  | "dibatalkan";

export type StatusTone = "blue" | "amber" | "green" | "red" | "gray" | "teal";

export const STATUS_LABEL: Record<SuratStatus, string> = {
  menunggu_dekan: "Menunggu disposisi Dekan",
  di_wd: "Tindak lanjut Wakil Dekan",
  kembali_tu: "Dikembalikan ke TU",
  draf: "Draf (TU)",
  verifikasi_wd: "Menunggu paraf Wakil Dekan",
  revisi: "Perlu revisi",
  pengesahan_dekan: "Menunggu pengesahan Dekan",
  terbit: "Terbit / siap distribusi",
  selesai: "Selesai",
  arsip: "Arsip permanen",
  dibatalkan: "Dibatalkan",
};

/** Label ringkas & ramah publik untuk halaman pelacakan. */
export const STATUS_PUBLIC_LABEL: Record<SuratStatus, string> = {
  menunggu_dekan: "Diterima & sedang ditinjau pimpinan",
  di_wd: "Sedang diproses bidang terkait",
  kembali_tu: "Finalisasi oleh Tata Usaha",
  draf: "Penyusunan dokumen",
  verifikasi_wd: "Verifikasi internal",
  revisi: "Perbaikan dokumen",
  pengesahan_dekan: "Menunggu pengesahan pimpinan",
  terbit: "Dokumen diterbitkan",
  selesai: "Selesai",
  arsip: "Selesai & diarsipkan",
  dibatalkan: "Dibatalkan",
};

export const STATUS_TONE: Record<SuratStatus, StatusTone> = {
  menunggu_dekan: "amber",
  di_wd: "blue",
  kembali_tu: "amber",
  draf: "gray",
  verifikasi_wd: "amber",
  revisi: "red",
  pengesahan_dekan: "amber",
  terbit: "teal",
  selesai: "green",
  arsip: "green",
  dibatalkan: "red",
};

export function statusLabel(status: string): string {
  return STATUS_LABEL[status as SuratStatus] ?? status;
}

export function statusPublicLabel(status: string): string {
  return STATUS_PUBLIC_LABEL[status as SuratStatus] ?? status;
}

export function statusTone(status: string): StatusTone {
  return STATUS_TONE[status as SuratStatus] ?? "gray";
}

export function isFinalStatus(status: string): boolean {
  return status === "selesai" || status === "arsip" || status === "dibatalkan";
}

/** Urutan tahap untuk progress bar (per jenis surat). */
export const MASUK_STEPS: SuratStatus[] = [
  "menunggu_dekan",
  "di_wd",
  "kembali_tu",
  "selesai",
];

export const KELUAR_STEPS: SuratStatus[] = [
  "draf",
  "verifikasi_wd",
  "pengesahan_dekan",
  "terbit",
  "arsip",
];
