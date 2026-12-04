import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { isTU } from "@/lib/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { TemplateManager, type TemplateCard } from "@/components/template-manager";

export const instant = false;

export default async function TemplatePage() {
  const user = await requireUser();
  if (!isTU(user)) redirect("/dashboard");

  const admin = createAdminClient();
  const [{ data: rows, error: rowError }, { data: kategori }] = await Promise.all([
    admin
      .from("template_surat")
      .select("id, nama, kode, jenis_surat, kategori_surat_id, perihal_default, file_name, is_active, kategori_surat(nama)")
      .order("nama", { ascending: true }),
    admin.from("kategori_surat").select("id, nama").eq("is_active", true).order("nama", { ascending: true }),
  ]);

  const cards: TemplateCard[] = (rows ?? []).map((row) => {
    const rel = row.kategori_surat as { nama: string } | { nama: string }[] | null;
    const kategoriNama = Array.isArray(rel) ? rel[0]?.nama : rel?.nama;
    return {
      id: row.id,
      nama: row.nama,
      kode: row.kode,
      jenis_surat: row.jenis_surat,
      kategori_nama: kategoriNama ?? null,
      perihal_default: row.perihal_default,
      file_name: row.file_name,
      is_active: row.is_active,
    };
  });

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
        <h1 className="font-display text-3xl">Templat surat</h1>
        <p className="max-w-2xl text-sm text-[var(--muted)]">
          Pasang jenis surat yang dipakai di TU. Saat mencatat surat, pilih templat agar perihal dan isinya terisi, lalu unduh berkasnya bila ada.
        </p>
      </div>
      <TemplateManager
        rows={cards}
        kategori={kategori ?? []}
        dbError={
          rowError
            ? "Tabel templat belum ada di basis data. Jalankan ulang supabase/siap-uji.sql di SQL Editor Supabase, lalu muat ulang halaman ini."
            : null
        }
      />
    </div>
  );
}
