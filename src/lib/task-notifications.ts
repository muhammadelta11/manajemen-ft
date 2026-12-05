/** Notifikasi penugasan — tetap “belum dibaca” sampai aksi selesai. */
export const STICKY_NOTIFICATION_TYPES = [
  "verifikasi_surat", // WD: tunggu paraf
  "surat_pengesahan", // Dekan: tunggu TTD
  "surat_menunggu_dekan", // Dekan: tunggu disposisi surat masuk
  "disposisi_baru", // WD: tunggu tindak lanjut disposisi
] as const;

export type StickyNotificationType = (typeof STICKY_NOTIFICATION_TYPES)[number];

export function isStickyNotificationType(tipe: string) {
  return (STICKY_NOTIFICATION_TYPES as readonly string[]).includes(tipe);
}

export function suratIdFromLinkPath(linkPath: string | null | undefined): string | null {
  if (!linkPath) return null;
  const m = linkPath.match(/^\/surat\/([0-9a-f-]{36})/i);
  return m?.[1] ?? null;
}
