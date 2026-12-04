import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { canManageSurat } from "@/lib/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { CatatSuratForm } from "@/components/catat-surat-form";
import { SuratKeluarForm } from "@/components/surat-keluar-form";

export const instant = false;

export default async function SuratBaruPage({
  searchParams,
}: {
  searchParams: Promise<{ balasanDari?: string; jenis?: string }>;
}) {
  const user = await requireUser();
  if (!canManageSurat(user.role)) redirect("/dashboard");

  const { balasanDari, jenis } = await searchParams;
  const admin = createAdminClient();
  const modeKeluar = Boolean(balasanDari) || jenis === "keluar" || !jenis;

  if (balasanDari) {
    const [{ data: masuk }, { data: disposisi }, { data: balasanAktif }] = await Promise.all([
      admin
        .from("surat")
        .select(
          "id, perihal, nomor_surat, asal_tujuan, pemohon_nama, kategori_surat_id, ringkasan, minta_balasan_at, status",
        )
        .eq("id", balasanDari)
        .eq("jenis_surat", "masuk")
        .is("deleted_at", null)
        .maybeSingle(),
      admin
        .from("disposisi")
        .select("catatan_tindak_lanjut, selesai_at")
        .eq("surat_id", balasanDari)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from("surat")
        .select("id, nomor_surat, perihal, created_at")
        .eq("balasan_dari_id", balasanDari)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

    if (!masuk) redirect("/surat");

    const mintaAt = (masuk as { minta_balasan_at?: string | null }).minta_balasan_at;
    const sudahUntukInstruksiIni = Boolean(
      mintaAt &&
        (balasanAktif ?? []).some(
          (b) => new Date(b.created_at as string).getTime() >= new Date(mintaAt).getTime(),
        ),
    );
    const bolehBalasan = Boolean(mintaAt) && !sudahUntukInstruksiIni;

    if (!bolehBalasan) {
      const terakhir = (balasanAktif ?? [])[0];
      return (
        <div className="mx-auto max-w-2xl space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
            <h1 className="font-display text-3xl">Balasan tidak bisa dibuat lagi</h1>
            <p className="mt-2 text-sm text-stone-600">
              {!mintaAt
                ? "Belum ada permintaan balasan dari Wakil Dekan untuk surat ini."
                : "Instruksi WD saat ini sudah punya surat keluar balasan. Untuk membuat lagi, WD harus meminta balasan ulang."}
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
            <p>
              Surat masuk:{" "}
              <Link href={`/surat/${masuk.id}`} className="font-semibold underline">
                {masuk.nomor_surat}
              </Link>
            </p>
            {terakhir ? (
              <p className="mt-2">
                Balasan terakhir:{" "}
                <Link href={`/surat/${terakhir.id}`} className="font-semibold underline">
                  {terakhir.nomor_surat}
                </Link>{" "}
                — {terakhir.perihal}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href={`/surat/${masuk.id}`}
              className="inline-flex h-10 items-center rounded-lg bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white"
            >
              Kembali ke surat masuk
            </Link>
            <Link href="/surat/baru?jenis=keluar" className="inline-flex h-10 items-center rounded-lg border px-4 text-sm font-semibold">
              Buat surat keluar mandiri
            </Link>
          </div>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
          <h1 className="font-display text-3xl">Buat surat keluar balasan</h1>
          <p className="mt-1 text-sm text-stone-600">
            Upload PDF yang sudah dibuat di Word. Data nomor/perihal/tujuan dibaca otomatis.
          </p>
        </div>
        <SuratKeluarForm
          kategoriId={masuk.kategori_surat_id}
          balasan={{
            id: masuk.id,
            perihalMasuk: masuk.perihal,
            nomorMasuk: masuk.nomor_surat,
            instruksiWd: disposisi?.catatan_tindak_lanjut?.trim() || null,
          }}
        />
      </div>
    );
  }

  if (modeKeluar && jenis !== "masuk") {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
            <h1 className="font-display text-3xl">Buat surat keluar</h1>
            <p className="mt-1 text-sm text-stone-600">
              Mandiri atau dari perintah langsung — tidak harus ada surat masuk. Upload PDF wajib.
            </p>
          </div>
          <Link href="/surat/baru?jenis=masuk" className="text-sm font-semibold text-[var(--brand-deep)] underline">
            Catat surat masuk
          </Link>
        </div>
        <SuratKeluarForm />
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl">Catat surat masuk</h1>
          <p className="text-sm text-stone-600">Registrasi softfile/scan di meja TU.</p>
        </div>
        <Link href="/surat/baru?jenis=keluar" className="text-sm font-semibold text-[var(--brand-deep)] underline">
          Buat surat keluar
        </Link>
      </div>
      <CatatSuratForm kategori={kategori ?? []} templat={templat ?? []} />
    </div>
  );
}
