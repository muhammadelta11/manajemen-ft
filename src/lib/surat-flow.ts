/**
 * Mesin status surat berjenjang (pure, aman diimpor di client & server).
 *
 * Surat masuk (2 jalur):
 *   - Publik /kirim (softfile) → menunggu_tu → sortir → kirim tujuan
 *   - TU scan kertas → PDF → menunggu_tu → sortir → kirim tujuan
 * Surat keluar: draf → verifikasi_wd → (revisi ⇄) → pengesahan_dekan → terbit → arsip
 *
 * Prinsip: setiap aksi penting = ganti status + jejak waktu (judul status ≈ judul riwayat).
 */

export type SuratStatus =
  | "menunggu_tu"
  | "valid_tu"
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

/** Label internal — disamakan dengan judul riwayat pelacakan. */
export const STATUS_LABEL: Record<SuratStatus, string> = {
  menunggu_tu: "Menunggu diperiksa TU",
  valid_tu: "Sortir disahkan Tata Usaha",
  menunggu_dekan: "Diteruskan ke Dekan",
  di_wd: "Diteruskan ke Wakil Dekan",
  kembali_tu: "Menunggu balasan / finalisasi TU",
  draf: "Draf (TU)",
  verifikasi_wd: "Menunggu paraf Wakil Dekan",
  revisi: "Perlu revisi",
  pengesahan_dekan: "Menunggu pengesahan Dekan",
  terbit: "Terbit / siap distribusi",
  selesai: "Selesai",
  arsip: "Arsip permanen",
  dibatalkan: "Dibatalkan",
};

/** Label publik di /lacak — bahasa yang sama dengan riwayat. */
export const STATUS_PUBLIC_LABEL: Record<SuratStatus, string> = {
  menunggu_tu: "Berkas diterima, menunggu pemeriksaan Tata Usaha",
  valid_tu: "Sortir disahkan Tata Usaha",
  menunggu_dekan: "Diteruskan ke Dekan, menunggu disposisi",
  di_wd: "Diteruskan ke Wakil Dekan",
  kembali_tu: "Menunggu balasan atau finalisasi Tata Usaha",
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
  menunggu_tu: "amber",
  valid_tu: "teal",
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

/** Boleh sortir / perbarui sortir sebelum surat dikirim ke tujuan. */
export function bolehSortir(status: string): boolean {
  return status === "menunggu_tu" || status === "valid_tu";
}

/** Urutan tahap untuk progress bar (per jenis surat). */
export const MASUK_STEPS: SuratStatus[] = [
  "menunggu_tu",
  "valid_tu",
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
