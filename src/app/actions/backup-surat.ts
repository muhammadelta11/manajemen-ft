"use server";

import { requireUser } from "@/lib/session";
import { canManageSurat } from "@/lib/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteStoredFile } from "@/lib/storage";
import { listSuratBulanan, monthRange, type BackupMonth } from "@/lib/backup-surat";
import { revalidatePath } from "next/cache";

export async function previewBackupBulananAction(tahun: number, bulan: number) {
  const user = await requireUser();
  if (!canManageSurat(user.role)) throw new Error("Hanya Tata Usaha yang dapat membuat backup.");
  if (!tahun || !bulan || bulan < 1 || bulan > 12) throw new Error("Bulan tidak valid.");

  const rows = await listSuratBulanan({ tahun, bulan });
  const denganBerkas = rows.filter((r) => r.file_arsip_key || r.signed_pdf_base64);
  const bytes = rows.reduce((n, r) => n + (r.file_arsip_size ?? 0), 0);
  const { from, to, label } = monthRange({ tahun, bulan });

  return {
    label,
    from,
    to,
    total: rows.length,
    denganBerkas: denganBerkas.length,
    bisaDilepas: rows.filter((r) => r.file_arsip_key || r.signed_pdf_base64).length,
    perkiraanMb: Math.round((bytes / (1024 * 1024)) * 10) / 10,
  };
}

/**
 * Setelah ZIP backup diunduh & disimpan aman:
 * hapus berkas dari storage + kosongkan signed_pdf_base64.
 * Metadata surat (nomor, perihal, status, tracking) tetap di database.
 */
export async function purgeBerkasBulananAction(tahun: number, bulan: number) {
  const user = await requireUser();
  if (!canManageSurat(user.role)) throw new Error("Hanya Tata Usaha yang dapat melepas berkas.");
  if (!tahun || !bulan || bulan < 1 || bulan > 12) throw new Error("Bulan tidak valid.");

  const month: BackupMonth = { tahun, bulan };
  const rows = await listSuratBulanan(month);
  const targets = rows.filter((r) => r.file_arsip_key || r.signed_pdf_base64);
  if (targets.length === 0) {
    return { dilepas: 0, label: monthRange(month).label };
  }

  const admin = createAdminClient();
  let dilepas = 0;

  for (const s of targets) {
    if (s.file_arsip_key) {
      try {
        await deleteStoredFile(s.file_arsip_key);
      } catch {
        /* lanjut update DB */
      }
    }

    const { error } = await admin
      .from("surat")
      .update({
        file_arsip_key: null,
        file_arsip_mime: null,
        file_arsip_size: null,
        file_arsip_checksum: null,
        signed_pdf_base64: null,
        // is_signed tetap — jejak pengesahan masih ada di surat_signature
      })
      .eq("id", s.id);

    if (!error) dilepas += 1;
  }

  await admin.from("audit_logs").insert({
    actor_id: user.id,
    aksi: "backup_purge_berkas",
    entitas: "surat",
    entitas_id: monthRange(month).label,
    sesudah: { dilepas, totalBulan: rows.length },
    alasan: `Lepas berkas storage setelah backup bulanan ${monthRange(month).label}`,
  });

  revalidatePath("/arsip");
  revalidatePath("/arsip/backup");
  revalidatePath("/surat");
  return { dilepas, label: monthRange(month).label };
}
