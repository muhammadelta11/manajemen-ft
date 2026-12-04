import { isDekan, isTU, isWakilDekan, type SessionUser } from "@/lib/rbac";

export type SuratAccessRow = {
  assigned_wd_id?: string | null;
  created_by?: string | null;
};

/**
 * Siapa boleh membaca berkas/pratinjau surat lewat API internal.
 * Pegawai biasa tidak boleh — hanya TU/super_admin/Dekan, atau WD yang ditugasi.
 */
export function canReadSuratBerkas(user: SessionUser, surat: SuratAccessRow): boolean {
  if (isTU(user)) return true;
  if (isDekan(user)) return true;
  if (isWakilDekan(user)) {
    return Boolean(surat.assigned_wd_id && surat.assigned_wd_id === user.id);
  }
  if (user.role === "pimpinan") return true;
  return false;
}
