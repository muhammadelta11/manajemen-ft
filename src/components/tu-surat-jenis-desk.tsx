import Link from "next/link";
import { formatDate } from "@/lib/utils";
import { statusLabel } from "@/lib/surat-flow";

export type TuJenis = "masuk" | "keluar";
export type TuFilterMasuk = "semua" | "sortir" | "balasan" | "kirim" | "scan";
export type TuFilterKeluar = "semua" | "proses" | "selesai";

export type TuSuratRow = {
  id: string;
  nomor_surat: string;
  kode_tracking: string | null;
  perihal: string;
  tanggal_surat: string;
  status: string;
  kanal: string | null;
  asal_tujuan: string | null;
  pemohon_nama: string | null;
  mengharapkan_balasan?: boolean | null;
  keperluan?: string | null;
};

const KANAL_SINGKAT: Record<string, string> = {
  hardcopy: "Scan kertas",
  aplikasi: "Lewat /kirim",
  softfile: "Softfile",
};

function statusTone(status: string) {
  if (status === "menunggu_tu" || status === "valid_tu") return "bg-amber-100 text-amber-950";
  if (status === "revisi") return "bg-rose-100 text-rose-950";
  if (status === "terbit" || status === "selesai" || status === "arsip") return "bg-emerald-100 text-emerald-950";
  if (status === "menunggu_dekan" || status === "pengesahan_dekan" || status === "verifikasi_wd") {
    return "bg-teal-100 text-teal-950";
  }
  return "bg-[var(--mist)] text-[var(--ink)]";
}

function hrefMasuk(filter: TuFilterMasuk, q?: string) {
  const params = new URLSearchParams();
  params.set("kotak", "masuk");
  if (filter !== "semua") params.set("filter", filter);
  if (q) params.set("q", q);
  return `/surat?${params.toString()}`;
}

function hrefKeluar(filter: TuFilterKeluar, q?: string) {
  const params = new URLSearchParams();
  params.set("kotak", "keluar");
  if (filter !== "semua") params.set("filter", filter);
  if (q) params.set("q", q);
  return `/surat?${params.toString()}`;
}

export function TuSuratJenisDesk({
  jenis,
  filter,
  query,
  counts,
  rows,
}: {
  jenis: TuJenis;
  filter: string;
  query?: string;
  counts: Record<string, number>;
  rows: TuSuratRow[];
}) {
  const isMasuk = jenis === "masuk";
  const filtersMasuk: { id: TuFilterMasuk; label: string; hint: string }[] = [
    { id: "semua", label: "Semua masuk", hint: "Seluruh surat masuk" },
    { id: "sortir", label: "Perlu sortir", hint: "Belum dikirim ke tujuan" },
    { id: "balasan", label: "Perlu balasan", hint: "Instruksi WD: buat keluar" },
    { id: "kirim", label: "Dari /kirim", hint: "Softfile pengirim" },
    { id: "scan", label: "Dari scan", hint: "Kertas di meja TU" },
  ];
  const filtersKeluar: { id: TuFilterKeluar; label: string; hint: string }[] = [
    { id: "semua", label: "Semua keluar", hint: "Seluruh surat keluar" },
    { id: "proses", label: "Dalam proses", hint: "Draf / paraf / TTD" },
    { id: "selesai", label: "Sudah terbit", hint: "Terbit atau arsip" },
  ];
  const filters = isMasuk ? filtersMasuk : filtersKeluar;
  const aktifFilter = filters.some((f) => f.id === filter) ? filter : "semua";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
          <h1 className="font-display text-3xl">{isMasuk ? "Surat masuk" : "Surat keluar"}</h1>
          <p className="mt-1 max-w-xl text-sm text-[var(--muted)]">
            {isMasuk
              ? "Dua jalur: pengirim lewat /kirim, atau kertas diterima lalu di-scan. Sortir dulu, baru kirim ke tujuan."
              : "Buat di Word, export PDF, unggah di sini. Lanjut paraf WD dan pengesahan Dekan."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={isMasuk ? "/surat?kotak=keluar" : "/surat?kotak=masuk"}
            className="inline-flex h-11 items-center rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-semibold"
          >
            {isMasuk ? "Ke surat keluar" : "Ke surat masuk"}
          </Link>
          {isMasuk ? (
            <>
              <Link
                href="/surat/scan"
                className="inline-flex h-11 items-center rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-semibold"
              >
                Scan kertas
              </Link>
              <Link
                href={hrefMasuk("sortir")}
                className="inline-flex h-11 items-center rounded-xl bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white"
              >
                Sortir
              </Link>
            </>
          ) : (
            <Link
              href="/surat/baru?jenis=keluar"
              className="inline-flex h-11 items-center rounded-xl bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white"
            >
              Buat surat keluar
            </Link>
          )}
        </div>
      </div>

      <div className="flex gap-2">
        <Link
          href="/surat?kotak=masuk"
          className={`rounded-full px-4 py-2 text-sm font-semibold ${
            isMasuk ? "bg-[var(--brand-deep)] text-white" : "bg-white border border-[var(--line)]"
          }`}
        >
          Masuk
        </Link>
        <Link
          href="/surat?kotak=keluar"
          className={`rounded-full px-4 py-2 text-sm font-semibold ${
            !isMasuk ? "bg-[var(--brand-deep)] text-white" : "bg-white border border-[var(--line)]"
          }`}
        >
          Keluar
        </Link>
        <Link href="/surat" className="rounded-full px-4 py-2 text-sm font-semibold text-[var(--muted)]">
          Semua kotak
        </Link>
      </div>

      <form className="panel flex gap-2 p-2">
        <input type="hidden" name="kotak" value={jenis} />
        {aktifFilter !== "semua" ? <input type="hidden" name="filter" value={aktifFilter} /> : null}
        <input
          name="q"
          defaultValue={query}
          placeholder={isMasuk ? "Cari perihal, nomor, kode, atau pengirim…" : "Cari perihal, nomor, atau tujuan…"}
          className="h-11 flex-1 rounded-xl border-0 bg-transparent px-3 text-sm outline-none"
        />
        <button type="submit" className="h-11 rounded-xl bg-[var(--mist)] px-4 text-sm font-semibold">
          Cari
        </button>
      </form>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {filters.map((tray) => {
          const aktif = aktifFilter === tray.id;
          const href = isMasuk
            ? hrefMasuk(tray.id as TuFilterMasuk, query)
            : hrefKeluar(tray.id as TuFilterKeluar, query);
          return (
            <Link
              key={tray.id}
              href={href}
              className={`rounded-2xl border p-4 transition ${
                aktif
                  ? "border-[var(--brand-deep)] bg-[var(--brand-deep)] text-white shadow-sm"
                  : "border-[var(--line)] bg-white hover:border-[var(--brand)]"
              }`}
            >
              <p
                className={`text-xs font-semibold uppercase tracking-[0.12em] ${
                  aktif ? "text-white/70" : "text-[var(--muted)]"
                }`}
              >
                {tray.label}
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums">{counts[tray.id] ?? 0}</p>
              <p className={`mt-1 text-sm ${aktif ? "text-white/80" : "text-[var(--muted)]"}`}>{tray.hint}</p>
            </Link>
          );
        })}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-display text-2xl">
            {filters.find((f) => f.id === aktifFilter)?.label ?? (isMasuk ? "Surat masuk" : "Surat keluar")}
          </h2>
          <p className="text-sm text-[var(--muted)]">{rows.length} surat</p>
        </div>
        <ul className="space-y-2">
          {rows.map((s) => (
            <li key={s.id}>
              <Link href={`/surat/${s.id}`} className="panel block p-4 transition hover:border-[var(--brand)]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold">{s.perihal}</p>
                    <p className="text-sm text-[var(--muted)]">
                      {isMasuk ? "Dari" : "Kepada"} {s.asal_tujuan || "—"}
                      {isMasuk ? ` · ${KANAL_SINGKAT[s.kanal ?? ""] ?? "Berkas"}` : ""} ·{" "}
                      {formatDate(s.tanggal_surat)}
                    </p>
                    <p className="font-mono text-xs text-[var(--muted)]">
                      {s.kode_tracking ?? s.nomor_surat}
                      {s.pemohon_nama ? ` · ${s.pemohon_nama}` : ""}
                    </p>
                    {isMasuk && s.mengharapkan_balasan ? (
                      <p className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-950">
                        Pengirim mengharapkan surat balasan
                      </p>
                    ) : null}
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone(s.status)}`}>
                    {statusLabel(s.status)}
                  </span>
                </div>
              </Link>
            </li>
          ))}
          {rows.length === 0 ? (
            <li className="panel p-6 text-sm text-[var(--muted)]">
              {isMasuk
                ? "Belum ada surat di filter ini. Scan kertas atau tunggu kiriman dari /kirim."
                : "Belum ada surat keluar. Buat PDF di Word lalu unggah."}
            </li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}

export function parseTuFilterMasuk(raw: string | undefined): TuFilterMasuk {
  if (raw === "sortir" || raw === "balasan" || raw === "kirim" || raw === "scan") return raw;
  return "semua";
}

export function parseTuFilterKeluar(raw: string | undefined): TuFilterKeluar {
  if (raw === "proses" || raw === "selesai") return raw;
  return "semua";
}
