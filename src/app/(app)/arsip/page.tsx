import Link from "next/link";
import { requireUser } from "@/lib/session";
import { isDekan } from "@/lib/rbac";
import { formatDate, formatDateTime } from "@/lib/utils";
import { statusLabel } from "@/lib/surat-flow";
import { ARAH_ARSIP, arahLabel } from "@/lib/arsip-rak";
import { createAdminClient } from "@/lib/supabase/admin";
import { DekanArsipDesk, type DekanArsipRow, type DekanArsipSisi } from "@/components/dekan-arsip-desk";

export const instant = false;

type ArsipRow = {
  id: string;
  nomor_surat: string;
  kode_tracking: string | null;
  perihal: string;
  tanggal_surat: string;
  status: string;
  arah_arsip: string | null;
  updated_at: string | null;
  template: { nama: string } | { nama: string }[] | null;
};

const DEKAN_MASUK = ["di_wd", "kembali_tu", "selesai", "arsip"] as const;
const DEKAN_KELUAR = ["terbit", "arsip"] as const;

function namaJenis(template: ArsipRow["template"]) {
  if (!template) return "Tanpa jenis";
  return Array.isArray(template) ? (template[0]?.nama ?? "Tanpa jenis") : template.nama;
}

async function loadDekanArsip(sisi: DekanArsipSisi, query: string | undefined) {
  const admin = createAdminClient();
  const fields =
    "id, nomor_surat, kode_tracking, perihal, tanggal_surat, status, asal_tujuan, jenis_surat, updated_at";

  const statuses = sisi === "masuk" ? [...DEKAN_MASUK] : [...DEKAN_KELUAR];

  let listQuery = admin
    .from("surat")
    .select(fields)
    .eq("jenis_surat", sisi)
    .in("status", statuses)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(120);

  if (query) {
    listQuery = listQuery.or(
      `nomor_surat.ilike.%${query}%,perihal.ilike.%${query}%,asal_tujuan.ilike.%${query}%,kode_tracking.ilike.%${query}%`,
    );
  }

  const [{ count: masukCount }, { count: keluarCount }, { data: list }] = await Promise.all([
    admin
      .from("surat")
      .select("id", { count: "exact", head: true })
      .eq("jenis_surat", "masuk")
      .in("status", [...DEKAN_MASUK])
      .is("deleted_at", null),
    admin
      .from("surat")
      .select("id", { count: "exact", head: true })
      .eq("jenis_surat", "keluar")
      .in("status", [...DEKAN_KELUAR])
      .is("deleted_at", null),
    listQuery,
  ]);

  return {
    counts: { masuk: masukCount ?? 0, keluar: keluarCount ?? 0 },
    rows: (list ?? []) as DekanArsipRow[],
  };
}

export default async function ArsipPage({
  searchParams,
}: {
  searchParams: Promise<{ rak?: string; q?: string }>;
}) {
  const user = await requireUser();
  const { rak, q } = await searchParams;
  const query = q?.trim();

  if (isDekan(user)) {
    const sisi: DekanArsipSisi = rak === "keluar" ? "keluar" : "masuk";
    const { counts, rows } = await loadDekanArsip(sisi, query);
    return <DekanArsipDesk sisi={sisi} query={query} counts={counts} rows={rows} />;
  }

  const sisi = rak === "keluar" ? "keluar" : "masuk";
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("surat")
    .select(
      "id, nomor_surat, kode_tracking, perihal, tanggal_surat, status, arah_arsip, updated_at, template:template_id(nama)",
    )
    .eq("jenis_surat", sisi)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(300);

  const rows = (data ?? []) as unknown as ArsipRow[];
  const groups = ARAH_ARSIP.map((rakArsip) => ({
    ...rakArsip,
    surat: rows.filter((row) => (row.arah_arsip || "dekan") === rakArsip.id),
  }));
  const lain = rows.filter((row) => !ARAH_ARSIP.some((rakArsip) => rakArsip.id === row.arah_arsip));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
            Tata Usaha
          </p>
          <h1 className="font-display text-3xl">Arsip surat</h1>
          <p className="max-w-2xl text-sm text-[var(--muted)]">
            Daftar ringkas di menu arsip. Unduh PDF bertanda untuk surat keluar yang sudah TTD.
          </p>
        </div>
        <Link
          href="/arsip/backup"
          className="inline-flex h-10 items-center rounded-xl bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white"
        >
          Backup bulanan
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link
          href="/arsip"
          className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
            sisi === "masuk" ? "bg-[var(--brand-deep)] text-white" : "bg-white"
          }`}
        >
          Surat masuk
        </Link>
        <Link
          href="/arsip?rak=keluar"
          className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
            sisi === "keluar" ? "bg-[var(--brand-deep)] text-white" : "bg-white"
          }`}
        >
          Surat keluar
        </Link>
        <Link
          href="/arsip/backup"
          className="rounded-full border border-[var(--line)] bg-white px-4 py-1.5 text-sm font-semibold"
        >
          Backup
        </Link>
      </div>

      {error ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Kolom rak arsip belum ada. Jalankan ulang supabase/siap-uji.sql di SQL Editor, lalu muat ulang
          halaman ini.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((group) => (
            <section key={group.id} className="panel p-3">
              <div className="flex items-baseline justify-between gap-2 px-1">
                <h2 className="text-base font-semibold">{group.label}</h2>
                <span className="text-xs text-[var(--muted)]">{group.surat.length}</span>
              </div>
              {group.id === "kaprodi" ? (
                <p className="mt-1 px-1 text-xs text-[var(--muted)]">
                  Wadah arsip. Alur Kaprodi menyusul; pengesahan tetap Dekan.
                </p>
              ) : null}
              <ul className="mt-2 overflow-hidden rounded-lg border border-[var(--line)]">
                {group.surat.length === 0 ? (
                  <li className="px-3 py-4 text-sm text-[var(--muted)]">Rak kosong.</li>
                ) : (
                  group.surat.map((s) => (
                    <li key={s.id} className="border-b border-[var(--line)] last:border-0">
                      <Link
                        href={`/arsip/${s.id}`}
                        className="flex items-start justify-between gap-2 px-3 py-2 hover:bg-[var(--mist)]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{s.perihal}</p>
                          <p className="truncate text-xs text-[var(--muted)]">
                            {namaJenis(s.template)} · {s.kode_tracking ?? s.nomor_surat}
                          </p>
                        </div>
                        <div className="shrink-0 text-right text-[11px] text-[var(--muted)]">
                          <p>
                            {sisi === "keluar"
                              ? formatDateTime(s.updated_at ?? s.tanggal_surat)
                              : formatDate(s.tanggal_surat)}
                          </p>
                          <p className="font-semibold text-[var(--brand-deep)]">
                            {statusLabel(s.status)}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))
                )}
              </ul>
            </section>
          ))}
          {lain.length > 0 ? (
            <section className="panel p-3">
              <h2 className="px-1 text-base font-semibold">{arahLabel(null)}</h2>
              <ul className="mt-2 overflow-hidden rounded-lg border border-[var(--line)]">
                {lain.map((s) => (
                  <li key={s.id} className="border-b border-[var(--line)] last:border-0">
                    <Link
                      href={`/arsip/${s.id}`}
                      className="block truncate px-3 py-2 text-sm font-semibold hover:bg-[var(--mist)]"
                    >
                      {s.perihal}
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
