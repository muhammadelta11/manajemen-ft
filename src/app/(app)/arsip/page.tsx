import Link from "next/link";
import { requireUser } from "@/lib/session";
import { formatDate } from "@/lib/utils";
import { statusLabel } from "@/lib/surat-flow";
import { ARAH_ARSIP, arahLabel } from "@/lib/arsip-rak";
import { createAdminClient } from "@/lib/supabase/admin";

export const instant = false;

type ArsipRow = {
  id: string;
  nomor_surat: string;
  kode_tracking: string | null;
  perihal: string;
  tanggal_surat: string;
  status: string;
  arah_arsip: string | null;
  template: { nama: string } | { nama: string }[] | null;
};

function namaJenis(template: ArsipRow["template"]) {
  if (!template) return "Tanpa jenis";
  return Array.isArray(template) ? (template[0]?.nama ?? "Tanpa jenis") : template.nama;
}

export default async function ArsipPage({
  searchParams,
}: {
  searchParams: Promise<{ rak?: string }>;
}) {
  await requireUser();
  const { rak } = await searchParams;
  const sisi = rak === "keluar" ? "keluar" : "masuk";
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("surat")
    .select("id, nomor_surat, kode_tracking, perihal, tanggal_surat, status, arah_arsip, template:template_id(nama)")
    .eq("jenis_surat", sisi)
    .is("deleted_at", null)
    .order("tanggal_surat", { ascending: false })
    .limit(300);

  const rows = (data ?? []) as unknown as ArsipRow[];
  const groups = ARAH_ARSIP.map((rakArsip) => ({
    ...rakArsip,
    surat: rows.filter((row) => (row.arah_arsip || "dekan") === rakArsip.id),
  }));
  const lain = rows.filter((row) => !ARAH_ARSIP.some((rakArsip) => rakArsip.id === row.arah_arsip));

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
        <h1 className="font-display text-3xl">Arsip surat</h1>
        <p className="max-w-2xl text-sm text-[var(--muted)]">
          Surat masuk dan keluar dikelompokkan menurut rak. Rak Kaprodi sudah ada sebagai wadah. Tanda tangan saat ini tetap hanya Dekan.
        </p>
      </div>

      <div className="flex gap-2">
        <Link
          href="/arsip"
          className={`rounded-full px-4 py-2 text-sm font-semibold ${
            sisi === "masuk" ? "bg-[var(--brand-deep)] text-white" : "bg-white"
          }`}
        >
          Surat masuk
        </Link>
        <Link
          href="/arsip?rak=keluar"
          className={`rounded-full px-4 py-2 text-sm font-semibold ${
            sisi === "keluar" ? "bg-[var(--brand-deep)] text-white" : "bg-white"
          }`}
        >
          Surat keluar
        </Link>
      </div>

      {error ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Kolom rak arsip belum ada. Jalankan ulang supabase/siap-uji.sql di SQL Editor, lalu muat ulang halaman ini.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((group) => (
            <section key={group.id} className="panel p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold">{group.label}</h2>
                <span className="text-sm text-[var(--muted)]">{group.surat.length}</span>
              </div>
              {group.id === "kaprodi" ? (
                <p className="mt-1 text-xs text-[var(--muted)]">Wadah arsip. Alur Kaprodi menyusul; pengesahan tetap Dekan.</p>
              ) : null}
              <ul className="mt-3 space-y-2">
                {group.surat.length === 0 ? (
                  <li className="text-sm text-[var(--muted)]">Rak ini masih kosong.</li>
                ) : (
                  group.surat.map((s) => (
                    <li key={s.id}>
                      <Link href={`/surat/${s.id}`} className="block rounded-lg bg-[var(--mist)] px-3 py-2">
                        <p className="font-semibold">{s.perihal}</p>
                        <p className="text-xs text-[var(--muted)]">
                          {namaJenis(s.template)} · {statusLabel(s.status)} · {formatDate(s.tanggal_surat)}
                        </p>
                      </Link>
                    </li>
                  ))
                )}
              </ul>
            </section>
          ))}
          {lain.length > 0 ? (
            <section className="panel p-4">
              <h2 className="text-lg font-semibold">{arahLabel(null)}</h2>
              <ul className="mt-3 space-y-2">
                {lain.map((s) => (
                  <li key={s.id}>
                    <Link href={`/surat/${s.id}`} className="block rounded-lg bg-[var(--mist)] px-3 py-2">
                      <p className="font-semibold">{s.perihal}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
