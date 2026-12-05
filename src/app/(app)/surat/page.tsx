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
import {
  TuSuratJenisDesk,
  parseTuFilterKeluar,
  parseTuFilterMasuk,
  type TuSuratRow,
} from "@/components/tu-surat-jenis-desk";

export const instant = false;

const KANAL: Record<string, string> = {
  hardcopy: "Kertas (scan)",
  softfile: "Softfile",
  aplikasi: "Aplikasi",
};

const KELUAR_PROSES = ["draf", "verifikasi_wd", "revisi", "pengesahan_dekan"] as const;
const KELUAR_SELESAI = ["terbit", "arsip"] as const;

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
  asal_tujuan: string | null;
  arah_arsip: string | null;
  kategori_surat_id: string | null;
  kategori: { nama: string } | { nama: string }[] | null;
};

function relNama(rel: { nama: string } | { nama: string }[] | null | undefined, fallback: string) {
  if (!rel) return fallback;
  return Array.isArray(rel) ? (rel[0]?.nama ?? fallback) : rel.nama;
}

async function loadDekanSurat(userId: string, box: DekanKotak, query: string | undefined) {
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
  return {
    counts: {
      aksi: semua.length,
      disposisi: semua.filter((s) => s.status === "menunggu_dekan").length,
      pengesahan: semua.filter((s) => s.status === "pengesahan_dekan").length,
    },
    rows: (list ?? []) as DekanSuratRow[],
  };
}

async function loadTuJenis(
  jenis: "masuk" | "keluar",
  filterRaw: string | undefined,
  query: string | undefined,
) {
  const admin = createAdminClient();
  const fields =
    "id, nomor_surat, kode_tracking, perihal, tanggal_surat, status, kanal, asal_tujuan, pemohon_nama, jenis_surat, mengharapkan_balasan, keperluan";

  const { data: ringkas } = await admin
    .from("surat")
    .select("id, status, kanal, jenis_surat, minta_balasan_at")
    .eq("jenis_surat", jenis)
    .is("deleted_at", null)
    .limit(500);

  const semua = ringkas ?? [];

  let listQuery = admin
    .from("surat")
    .select(fields)
    .eq("jenis_surat", jenis)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(100);

  if (jenis === "masuk") {
    const filter = parseTuFilterMasuk(filterRaw);
    if (filter === "sortir") listQuery = listQuery.in("status", ["menunggu_tu", "valid_tu"]);
    if (filter === "balasan") {
      listQuery = listQuery.eq("status", "kembali_tu").not("minta_balasan_at", "is", null);
    }
    if (filter === "kirim") listQuery = listQuery.eq("kanal", "aplikasi");
    if (filter === "scan") listQuery = listQuery.eq("kanal", "hardcopy");

    if (query) {
      listQuery = listQuery.or(
        `nomor_surat.ilike.%${query}%,perihal.ilike.%${query}%,asal_tujuan.ilike.%${query}%,kode_tracking.ilike.%${query}%,pemohon_nama.ilike.%${query}%`,
      );
    }

    const { data: list } = await listQuery;
    return {
      filter,
      counts: {
        semua: semua.length,
        sortir: semua.filter((s) => s.status === "menunggu_tu" || s.status === "valid_tu").length,
        balasan: semua.filter((s) => s.status === "kembali_tu" && Boolean(s.minta_balasan_at)).length,
        kirim: semua.filter((s) => s.kanal === "aplikasi").length,
        scan: semua.filter((s) => s.kanal === "hardcopy").length,
        proses: 0,
        selesai: 0,
      } satisfies Record<string, number>,
      rows: (list ?? []) as TuSuratRow[],
    };
  }

  const filter = parseTuFilterKeluar(filterRaw);
  if (filter === "proses") listQuery = listQuery.in("status", [...KELUAR_PROSES]);
  if (filter === "selesai") listQuery = listQuery.in("status", [...KELUAR_SELESAI]);

  if (query) {
    listQuery = listQuery.or(
      `nomor_surat.ilike.%${query}%,perihal.ilike.%${query}%,asal_tujuan.ilike.%${query}%,kode_tracking.ilike.%${query}%`,
    );
  }

  const { data: list } = await listQuery;
  return {
    filter,
    counts: {
      semua: semua.length,
      sortir: 0,
      balasan: 0,
      kirim: 0,
      scan: 0,
      proses: semua.filter((s) => (KELUAR_PROSES as readonly string[]).includes(s.status)).length,
      selesai: semua.filter((s) => (KELUAR_SELESAI as readonly string[]).includes(s.status)).length,
    } satisfies Record<string, number>,
    rows: (list ?? []) as TuSuratRow[],
  };
}

export default async function SuratListPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; kotak?: string; kategori?: string; filter?: string }>;
}) {
  const user = await requireUser();
  const { q, kotak, kategori, filter } = await searchParams;
  const query = q?.trim();

  if (isDekan(user)) {
    const box = parseDekanKotak(kotak);
    const { counts, rows } = await loadDekanSurat(user.id, box, query);
    return <DekanSuratDesk box={box} query={query} counts={counts} rows={rows} />;
  }

  if (kotak === "masuk" || kotak === "keluar") {
    const data = await loadTuJenis(kotak, filter, query);
    return (
      <TuSuratJenisDesk
        jenis={kotak}
        filter={data.filter}
        query={query}
        counts={data.counts}
        rows={data.rows}
      />
    );
  }

  const box = kotak || "semua";
  const tu = canManageSurat(user.role);
  const admin = createAdminClient();

  const { data: kategoriList } = await admin
    .from("kategori_surat")
    .select("id, nama, kode")
    .eq("is_active", true)
    .order("nama");

  const kategoriId = (kategoriList ?? []).some((row) => row.id === kategori) ? kategori! : "";

  let req = admin
    .from("surat")
    .select(
      "id, nomor_surat, kode_tracking, jenis_surat, perihal, tanggal_surat, status, kanal, pemohon_nama, asal_tujuan, arah_arsip, kategori_surat_id, kategori:kategori_surat_id(nama)",
    )
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(120);

  if (box === "kertas") req = req.eq("kanal", "hardcopy");
  if (box === "aplikasi") req = req.eq("kanal", "aplikasi");
  if (box === "periksa") req = req.in("status", ["menunggu_tu", "valid_tu"]);
  if (kategoriId) req = req.eq("kategori_surat_id", kategoriId);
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
      .select(
        "id, nomor_surat, kode_tracking, jenis_surat, perihal, tanggal_surat, status, kanal, pemohon_nama, kategori_surat_id",
      )
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(120);
    rows = ((fallback.data ?? []) as unknown as SuratListRow[]).map((row) => ({
      ...row,
      asal_tujuan: null,
      arah_arsip: null,
      kategori: null,
    }));
    schemaReady = false;
  }

  const ringkas = await admin
    .from("surat")
    .select("id, jenis_surat, status, kanal, kategori_surat_id")
    .is("deleted_at", null)
    .limit(500);
  const semua = ringkas.data ?? [];

  const hitung = {
    masuk: semua.filter((s) => s.jenis_surat === "masuk").length,
    keluar: semua.filter((s) => s.jenis_surat === "keluar").length,
    periksa: semua.filter((s) => s.status === "menunggu_tu" || s.status === "valid_tu").length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
          <h1 className="font-display text-3xl">Meja surat</h1>
          <p className="text-sm text-[var(--muted)]">Pilih surat masuk atau surat keluar.</p>
        </div>
        {tu ? (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/surat/scan"
              className="inline-flex h-11 items-center rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-semibold"
            >
              Scan kertas
            </Link>
            <Link
              href="/surat/baru?jenis=keluar"
              className="inline-flex h-11 items-center rounded-xl bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white"
            >
              Buat surat keluar
            </Link>
          </div>
        ) : null}
      </div>

      <form className="panel flex gap-2 p-2">
        {box !== "semua" ? <input type="hidden" name="kotak" value={box} /> : null}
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

      <section className="grid gap-3 sm:grid-cols-3">
        <Link
          href="/surat?kotak=masuk"
          className="rounded-2xl border border-[var(--line)] bg-white p-5 transition hover:border-[var(--brand)]"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Surat masuk</p>
          <p className="mt-2 text-4xl font-bold tabular-nums">{hitung.masuk}</p>
          <p className="mt-2 text-sm text-[var(--muted)]">/kirim atau scan kertas → sortir</p>
        </Link>
        <Link
          href="/surat?kotak=keluar"
          className="rounded-2xl border border-[var(--line)] bg-white p-5 transition hover:border-[var(--brand)]"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Surat keluar</p>
          <p className="mt-2 text-4xl font-bold tabular-nums">{hitung.keluar}</p>
          <p className="mt-2 text-sm text-[var(--muted)]">Word → PDF → unggah → paraf/TTD</p>
        </Link>
        <Link
          href="/surat?kotak=masuk&filter=sortir"
          className="rounded-2xl border border-amber-200 bg-amber-50 p-5 transition hover:border-amber-400"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-900/70">Perlu sortir</p>
          <p className="mt-2 text-4xl font-bold tabular-nums text-amber-950">{hitung.periksa}</p>
          <p className="mt-2 text-sm text-amber-900/80">Menunggu pemeriksaan TU</p>
        </Link>
      </section>

      {(box === "periksa" || box === "aplikasi" || box === "kertas" || kategoriId || query) && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl">
                {box === "periksa"
                  ? "Perlu sortir"
                  : box === "aplikasi"
                    ? "Dari /kirim"
                    : box === "kertas"
                      ? "Dari scan"
                      : (kategoriList ?? []).find((k) => k.id === kategoriId)?.nama ?? "Hasil pencarian"}
              </h2>
              <p className="text-sm text-[var(--muted)]">{rows.length} berkas</p>
            </div>
            <Link href="/surat" className="text-sm font-semibold text-[var(--brand-deep)]">
              Kembali
            </Link>
          </div>
          <ul className="space-y-2">
            {rows.map((s) => (
              <li key={s.id}>
                <Link href={`/surat/${s.id}`} className="panel block p-4 transition hover:border-[var(--brand)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{s.perihal}</p>
                    <span className="rounded-full bg-[var(--mist)] px-2 py-0.5 text-xs font-semibold">
                      {statusLabel(s.status)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    {relNama(s.kategori, "Tanpa kategori")} · {s.jenis_surat === "masuk" ? "Masuk" : "Keluar"} ·{" "}
                    {arahLabel(s.arah_arsip)} · {KANAL[s.kanal ?? ""] ?? "Softfile"} · {formatDate(s.tanggal_surat)}
                  </p>
                  <p className="mt-1 font-mono text-xs text-[var(--muted)]">
                    {s.kode_tracking ?? s.nomor_surat}
                    {s.pemohon_nama ? ` · ${s.pemohon_nama}` : ""}
                  </p>
                </Link>
              </li>
            ))}
            {rows.length === 0 ? <li className="panel p-6 text-sm text-[var(--muted)]">Kosong.</li> : null}
          </ul>
        </section>
      )}
    </div>
  );
}
