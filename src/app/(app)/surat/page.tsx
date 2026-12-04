import Link from "next/link";
import { requireUser } from "@/lib/session";
import { canManageSurat, isDekan } from "@/lib/rbac";
import { formatDate } from "@/lib/utils";
import { statusLabel } from "@/lib/surat-flow";
import { arahLabel } from "@/lib/arsip-rak";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  DekanSuratDesk,
  parseDekanKotak,
  type DekanKotak,
  type DekanSuratRow,
} from "@/components/dekan-surat-desk";

export const instant = false;

const KANAL: Record<string, string> = {
  hardcopy: "Kertas (scan)",
  softfile: "Softfile",
  aplikasi: "Aplikasi",
};

type SuratListRow = {
  id: string;
  nomor_surat: string;
  kode_tracking: string | null;
  jenis_surat: string;
  perihal: string;
  tanggal_surat: string;
  status: string;
  kanal: string | null;
  pemohon_nama: string | null;
  arah_arsip: string | null;
  kategori_surat_id: string | null;
  template_id: string | null;
  template: { nama: string } | { nama: string }[] | null;
  kategori: { nama: string } | { nama: string }[] | null;
};

function relNama(rel: { nama: string } | { nama: string }[] | null | undefined, fallback: string) {
  if (!rel) return fallback;
  return Array.isArray(rel) ? (rel[0]?.nama ?? fallback) : rel.nama;
}

async function loadDekanSurat(
  userId: string,
  box: DekanKotak,
  query: string | undefined,
) {
  const admin = createAdminClient();
  const fields =
    "id, nomor_surat, kode_tracking, jenis_surat, perihal, tanggal_surat, status, asal_tujuan";

  let listQuery = admin
    .from("surat")
    .select(fields)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(80)
    .or(`current_holder_id.eq.${userId},current_holder_id.is.null`);

  if (box === "disposisi") listQuery = listQuery.eq("status", "menunggu_dekan");
  else if (box === "pengesahan") listQuery = listQuery.eq("status", "pengesahan_dekan");
  else listQuery = listQuery.in("status", ["menunggu_dekan", "pengesahan_dekan"]);

  if (query) {
    listQuery = listQuery.or(
      `nomor_surat.ilike.%${query}%,perihal.ilike.%${query}%,asal_tujuan.ilike.%${query}%,kode_tracking.ilike.%${query}%`,
    );
  }

  const [{ data: ringkas }, { data: list }] = await Promise.all([
    admin
      .from("surat")
      .select("id, status")
      .in("status", ["menunggu_dekan", "pengesahan_dekan"])
      .is("deleted_at", null)
      .or(`current_holder_id.eq.${userId},current_holder_id.is.null`)
      .limit(300),
    listQuery,
  ]);

  const semua = ringkas ?? [];
  const counts = {
    aksi: semua.length,
    disposisi: semua.filter((s) => s.status === "menunggu_dekan").length,
    pengesahan: semua.filter((s) => s.status === "pengesahan_dekan").length,
  };

  return {
    counts,
    rows: (list ?? []) as DekanSuratRow[],
  };
}

export default async function SuratListPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; kotak?: string; kategori?: string; jenis?: string }>;
}) {
  const user = await requireUser();
  const { q, kotak, kategori, jenis } = await searchParams;
  const query = q?.trim();

  if (isDekan(user)) {
    const box = parseDekanKotak(kotak);
    const { counts, rows } = await loadDekanSurat(user.id, box, query);
    return <DekanSuratDesk box={box} query={query} counts={counts} rows={rows} />;
  }

  const box = kotak || "semua";
  const tu = canManageSurat(user.role);
  const admin = createAdminClient();

  const [{ data: kategoriList }, { data: templat }] = await Promise.all([
    admin.from("kategori_surat").select("id, nama, kode").eq("is_active", true).order("nama"),
    admin.from("template_surat").select("id, nama, jenis_surat").eq("is_active", true).order("nama"),
  ]);

  const kategoriId = (kategoriList ?? []).some((row) => row.id === kategori) ? kategori! : "";
  const jenisId = (templat ?? []).some((row) => row.id === jenis) ? jenis! : "";

  let req = admin
    .from("surat")
    .select(
      "id, nomor_surat, kode_tracking, jenis_surat, perihal, tanggal_surat, status, kanal, pemohon_nama, arah_arsip, kategori_surat_id, template_id, template:template_id(nama), kategori:kategori_surat_id(nama)",
    )
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(120);

  if (box === "masuk") req = req.eq("jenis_surat", "masuk");
  if (box === "keluar") req = req.eq("jenis_surat", "keluar");
  if (box === "kertas") req = req.eq("kanal", "hardcopy");
  if (box === "aplikasi") req = req.eq("kanal", "aplikasi");
  if (box === "periksa") req = req.in("status", ["menunggu_tu", "valid_tu"]);
  if (kategoriId) req = req.eq("kategori_surat_id", kategoriId);
  if (jenisId) req = req.eq("template_id", jenisId);
  if (query) {
    req = req.or(
      `nomor_surat.ilike.%${query}%,perihal.ilike.%${query}%,asal_tujuan.ilike.%${query}%,kode_tracking.ilike.%${query}%`,
    );
  }

  const { data: surat, error } = await req;
  let rows = (surat ?? []) as unknown as SuratListRow[];
  let schemaReady = !error;

  if (error) {
    const fallback = await admin
      .from("surat")
      .select("id, nomor_surat, kode_tracking, jenis_surat, perihal, tanggal_surat, status, kanal, pemohon_nama, kategori_surat_id")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(120);
    rows = ((fallback.data ?? []) as unknown as SuratListRow[]).map((row) => ({
      ...row,
      arah_arsip: null,
      template_id: null,
      template: null,
      kategori: null,
    }));
    schemaReady = false;
  }

  const ringkas = await admin
    .from("surat")
    .select("id, jenis_surat, status, kanal, kategori_surat_id, template_id")
    .is("deleted_at", null)
    .limit(500);
  const semua = ringkas.data ?? [];

  const hitung = {
    semua: semua.length,
    masuk: semua.filter((s) => s.jenis_surat === "masuk").length,
    keluar: semua.filter((s) => s.jenis_surat === "keluar").length,
    periksa: semua.filter((s) => s.status === "menunggu_tu" || s.status === "valid_tu").length,
    aplikasi: semua.filter((s) => s.kanal === "aplikasi").length,
    kertas: semua.filter((s) => s.kanal === "hardcopy").length,
  };

  function deskHref(next: { kotak?: string; kategori?: string; jenis?: string }) {
    const params = new URLSearchParams();
    const nextKotak = next.kotak === undefined ? box : next.kotak;
    const nextKategori = next.kategori === undefined ? kategoriId : next.kategori;
    const nextJenis = next.jenis === undefined ? jenisId : next.jenis;
    if (nextKotak && nextKotak !== "semua") params.set("kotak", nextKotak);
    if (nextKategori) params.set("kategori", nextKategori);
    if (nextJenis) params.set("jenis", nextJenis);
    if (query) params.set("q", query);
    const text = params.toString();
    return text ? `/surat?${text}` : "/surat";
  }

  const trayUtama = [
    { id: "semua", label: "Semua surat", count: hitung.semua, tone: "ink" },
    { id: "periksa", label: "Perlu diperiksa", count: hitung.periksa, tone: "amber" },
    { id: "masuk", label: "Surat masuk", count: hitung.masuk, tone: "teal" },
    { id: "keluar", label: "Surat keluar", count: hitung.keluar, tone: "blue" },
    { id: "aplikasi", label: "Dari aplikasi", count: hitung.aplikasi, tone: "green" },
    { id: "kertas", label: "Dari kertas", count: hitung.kertas, tone: "stone" },
  ] as const;

  const judulKotak =
    trayUtama.find((t) => t.id === box)?.label ??
    (kategoriList ?? []).find((k) => k.id === kategoriId)?.nama ??
    (templat ?? []).find((t) => t.id === jenisId)?.nama ??
    "Meja surat";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
          <h1 className="font-display text-3xl">Meja surat</h1>
          <p className="text-sm text-[var(--muted)]">Pilih kotak jenis atau kategori, seperti meja persuratan.</p>
        </div>
        {tu ? (
          <div className="flex flex-wrap gap-2">
            <Link href="/surat/scan" className="inline-flex h-11 items-center rounded-xl bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white">
              Scan kertas
            </Link>
            <Link href="/surat/baru" className="inline-flex h-11 items-center rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-semibold">
              Kirim softfile
            </Link>
            <Link href="/arsip" className="inline-flex h-11 items-center rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-semibold">
              Arsip
            </Link>
          </div>
        ) : null}
      </div>

      <form className="panel flex gap-2 p-2">
        {box !== "semua" ? <input type="hidden" name="kotak" value={box} /> : null}
        {kategoriId ? <input type="hidden" name="kategori" value={kategoriId} /> : null}
        {jenisId ? <input type="hidden" name="jenis" value={jenisId} /> : null}
        <input
          name="q"
          defaultValue={query}
          placeholder="Cari perihal, nomor, atau kode…"
          className="h-11 flex-1 rounded-xl border-0 bg-transparent px-3 text-sm outline-none"
        />
        <button type="submit" className="h-11 rounded-xl bg-[var(--mist)] px-4 text-sm font-semibold">
          Cari
        </button>
      </form>

      {!schemaReady ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Sebagian kolom meja surat belum tersedia. Jalankan ulang supabase/siap-uji.sql, lalu muat ulang.
        </p>
      ) : null}

      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Kotak meja</h2>
          {(box !== "semua" || kategoriId || jenisId) && (
            <Link href="/surat" className="text-sm font-semibold text-[var(--brand-deep)]">
              Reset meja
            </Link>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {trayUtama.map((tray) => {
            const aktif = box === tray.id && !kategoriId && !jenisId;
            return (
              <Link
                key={tray.id}
                href={deskHref({ kotak: tray.id, kategori: "", jenis: "" })}
                className={`rounded-2xl border p-4 transition ${
                  aktif
                    ? "border-[var(--brand-deep)] bg-[var(--brand-deep)] text-white shadow-sm"
                    : "border-[var(--line)] bg-white hover:border-[var(--brand)]"
                }`}
              >
                <p className={`text-xs font-semibold uppercase tracking-[0.12em] ${aktif ? "text-white/70" : "text-[var(--muted)]"}`}>
                  {tray.label}
                </p>
                <p className="mt-2 text-3xl font-bold tabular-nums">{tray.count}</p>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Kategori surat</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(kategoriList ?? []).map((kat) => {
            const count = semua.filter((s) => s.kategori_surat_id === kat.id).length;
            const aktif = kategoriId === kat.id;
            return (
              <Link
                key={kat.id}
                href={deskHref({ kategori: kat.id, jenis: "" })}
                className={`rounded-2xl border p-4 transition ${
                  aktif
                    ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                    : "border-[var(--line)] bg-white hover:border-[var(--brand)]"
                }`}
              >
                <p className={`text-xs font-semibold uppercase tracking-[0.12em] ${aktif ? "text-white/70" : "text-[var(--muted)]"}`}>
                  {kat.kode}
                </p>
                <p className="mt-1 text-lg font-semibold">{kat.nama}</p>
                <p className={`mt-2 text-sm tabular-nums ${aktif ? "text-white/80" : "text-[var(--muted)]"}`}>{count} surat</p>
              </Link>
            );
          })}
          <Link
            href={deskHref({ kategori: "", jenis: "" })}
            className={`rounded-2xl border border-dashed p-4 transition ${
              !kategoriId ? "border-[var(--line)] bg-[var(--mist)]" : "border-[var(--line)] bg-white hover:border-[var(--brand)]"
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Tanpa filter</p>
            <p className="mt-1 text-lg font-semibold">Semua kategori</p>
            <p className="mt-2 text-sm text-[var(--muted)]">{hitung.semua} surat</p>
          </Link>
        </div>
      </section>

      {(templat ?? []).length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Jenis dari templat</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(templat ?? []).map((t) => {
              const count = semua.filter((s) => s.template_id === t.id).length;
              const aktif = jenisId === t.id;
              return (
                <Link
                  key={t.id}
                  href={deskHref({ jenis: t.id })}
                  className={`rounded-2xl border p-4 transition ${
                    aktif
                      ? "border-teal-800 bg-teal-800 text-white"
                      : "border-[var(--line)] bg-white hover:border-[var(--brand)]"
                  }`}
                >
                  <p className={`text-xs font-semibold uppercase tracking-[0.12em] ${aktif ? "text-white/70" : "text-[var(--muted)]"}`}>
                    {t.jenis_surat === "keluar" ? "Keluar" : "Masuk"}
                  </p>
                  <p className="mt-1 text-lg font-semibold">{t.nama}</p>
                  <p className={`mt-2 text-sm tabular-nums ${aktif ? "text-white/80" : "text-[var(--muted)]"}`}>{count} surat</p>
                </Link>
              );
            })}
          </div>
        </section>
      ) : tu ? (
        <p className="text-sm text-[var(--muted)]">
          Belum ada templat jenis surat. Pasang di{" "}
          <Link href="/template" className="font-semibold text-[var(--brand-deep)] underline">
            Templat
          </Link>{" "}
          agar muncul sebagai kotak jenis.
        </p>
      ) : null}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl">{judulKotak}</h2>
            <p className="text-sm text-[var(--muted)]">{rows.length} berkas di kotak ini</p>
          </div>
        </div>
        <ul className="space-y-2">
          {rows.map((s) => (
            <li key={s.id}>
              <Link href={`/surat/${s.id}`} className="panel block p-4 transition hover:border-[var(--brand)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">{s.perihal}</p>
                  <span className="rounded-full bg-[var(--mist)] px-2 py-0.5 text-xs font-semibold">{statusLabel(s.status)}</span>
                </div>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  {relNama(s.kategori, "Tanpa kategori")} · {relNama(s.template, s.jenis_surat === "masuk" ? "Masuk" : "Keluar")} ·{" "}
                  {arahLabel(s.arah_arsip)} · {KANAL[s.kanal ?? ""] ?? "Softfile"} · {formatDate(s.tanggal_surat)}
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--muted)]">
                  {s.kode_tracking ?? s.nomor_surat}
                  {s.pemohon_nama ? ` · ${s.pemohon_nama}` : ""}
                </p>
              </Link>
            </li>
          ))}
          {rows.length === 0 ? <li className="panel p-6 text-sm text-[var(--muted)]">Kotak ini masih kosong.</li> : null}
        </ul>
      </section>
    </div>
  );
}
