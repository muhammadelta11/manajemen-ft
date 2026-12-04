import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { canManageSurat } from "@/lib/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { CatatSuratForm } from "@/components/catat-surat-form";
import { BalasanSuratForm } from "@/components/balasan-surat-form";

export const instant = false;

function nomorUsulanKeluar(tahun: number) {
  const n = String(Math.floor(Math.random() * 900000) + 100000);
  return `FT/K/${tahun}/${n}`;
}

export default async function SuratBaruPage({
  searchParams,
}: {
  searchParams: Promise<{ balasanDari?: string }>;
}) {
  const user = await requireUser();
  if (!canManageSurat(user.role)) redirect("/dashboard");

  const { balasanDari } = await searchParams;
  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const tahun = new Date().getFullYear();

  if (balasanDari) {
    const [{ data: masuk }, { data: disposisi }] = await Promise.all([
      admin
        .from("surat")
        .select("id, perihal, nomor_surat, asal_tujuan, pemohon_nama, kategori_surat_id, ringkasan")
        .eq("id", balasanDari)
        .eq("jenis_surat", "masuk")
        .is("deleted_at", null)
        .maybeSingle(),
      admin
        .from("disposisi")
        .select("catatan_tindak_lanjut")
        .eq("surat_id", balasanDari)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (!masuk) redirect("/surat");

    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
          <h1 className="font-display text-3xl">Buat surat keluar balasan</h1>
          <p className="mt-1 text-sm text-stone-600">
            Susun draf sekarang. Setelah itu: paraf WD → TTD Dekan → TU kirim.
          </p>
        </div>
        <BalasanSuratForm
          ctx={{
            id: masuk.id,
            perihal: masuk.perihal,
            nomorSurat: masuk.nomor_surat,
            tujuan: masuk.pemohon_nama || masuk.asal_tujuan,
            kategoriId: masuk.kategori_surat_id,
            instruksiWd: disposisi?.catatan_tindak_lanjut?.trim() || null,
            nomorUsulan: nomorUsulanKeluar(tahun),
            tanggalHariIni: today,
          }}
        />
      </div>
    );
  }

  const [{ data: kategori }, { data: templat }] = await Promise.all([
    admin.from("kategori_surat").select("id, nama").eq("is_active", true).order("nama", { ascending: true }),
    admin
      .from("template_surat")
      .select("id, nama, jenis_surat, kategori_surat_id, perihal_default, konten, file_name")
      .eq("is_active", true)
      .order("nama", { ascending: true }),
  ]);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="font-display text-3xl">Catat surat</h1>
        <p className="text-sm text-stone-600">Pilih templat jenis surat, atau isi langsung dari berkas.</p>
      </div>
      <CatatSuratForm kategori={kategori ?? []} templat={templat ?? []} />
    </div>
  );
}
