import { isDekan, isTU, isWakilDekan, type SessionUser } from "@/lib/rbac";

export type SuratAccessRow = {
  assigned_wd_id?: string | null;
  created_by?: string | null;
};

/**
 * Siapa boleh membuka halaman detail / berkas / pratinjau surat.
 * Pegawai biasa tidak boleh menebak UUID surat.
 */
export function canViewSurat(user: SessionUser, surat: SuratAccessRow): boolean {
  if (isTU(user)) return true;
  if (isDekan(user)) return true;
  if (isWakilDekan(user)) {
    return Boolean(surat.assigned_wd_id && surat.assigned_wd_id === user.id);
  }
  return false;
}

/** Alias untuk API berkas — sama dengan hak lihat detail. */
export function canReadSuratBerkas(user: SessionUser, surat: SuratAccessRow): boolean {
  return canViewSurat(user, surat);
}
