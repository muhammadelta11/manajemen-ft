/** Notifikasi penugasan — tetap “belum dibaca” sampai aksi selesai. */
export const STICKY_NOTIFICATION_TYPES = [
  "verifikasi_surat", // WD: tunggu paraf
  "surat_pengesahan", // Dekan: tunggu TTD
  "surat_menunggu_dekan", // Dekan: tunggu disposisi surat masuk
  "disposisi_baru", // WD: tunggu tindak lanjut disposisi
] as const;

/** Notifikasi terkait aksi pejabat yang tidak perlu menumpuk di inbox. */
export const ACTION_CLEAR_NOTIFICATION_TYPES = [
  ...STICKY_NOTIFICATION_TYPES,
  "ttd_dekan", // konfirmasi TTD ke diri sendiri — jangan menumpuk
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

/** Status surat yang masih butuh aksi untuk tipe notifikasi ini. */
export function activeStatusesForNotificationType(tipe: string): string[] | null {
  switch (tipe) {
    case "surat_pengesahan":
      return ["pengesahan_dekan"];
    case "surat_menunggu_dekan":
      return ["menunggu_dekan"];
    case "verifikasi_surat":
      return ["verifikasi_wd"];
    case "disposisi_baru":
      return ["di_wd"];
    case "ttd_dekan":
      // Konfirmasi TTD: selalu boleh dibersihkan dari inbox pejabat
      return [];
    default:
      return null;
  }
}
