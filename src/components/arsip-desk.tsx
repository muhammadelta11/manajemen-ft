import Link from "next/link";
import { formatDate, formatDateTime } from "@/lib/utils";
import { statusLabel } from "@/lib/surat-flow";

export type ArsipSisi = "masuk" | "keluar";

export type ArsipDeskRow = {
  id: string;
  nomor_surat: string;
  kode_tracking: string | null;
  perihal: string;
  tanggal_surat: string;
  status: string;
  asal_tujuan: string | null;
  updated_at?: string | null;
  is_signed?: boolean | null;
};

export function ArsipDesk({
  roleLabel,
  subtitle,
  sisi,
  query,
  counts,
  rows,
  showBackup = false,
  detailBase = "/arsip",
}: {
  roleLabel: string;
  subtitle: string;
  sisi: ArsipSisi;
  query?: string;
  counts: { masuk: number; keluar: number };
  rows: ArsipDeskRow[];
  showBackup?: boolean;
  /** Prefiks detail; default /arsip/[id] */
  detailBase?: string;
}) {
  function hrefFor(next: { sisi?: ArsipSisi; q?: string }) {
    const params = new URLSearchParams();
    const nextSisi = next.sisi ?? sisi;
    if (nextSisi === "keluar") params.set("rak", "keluar");
    const q = next.q === undefined ? query : next.q;
    if (q) params.set("q", q);
    const text = params.toString();
    return text ? `/arsip?${text}` : "/arsip";
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl space-y-4 overflow-x-clip sm:space-y-5">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-[12rem]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
            {roleLabel}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl">Arsip</h1>
          <p className="mt-1 break-words text-sm text-[var(--muted)]">{subtitle}</p>
        </div>
        {showBackup ? (
          <Link
            href="/arsip/backup"
            className="inline-flex h-10 shrink-0 items-center rounded-xl bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white"
          >
            Backup
          </Link>
        ) : null}
      </div>

      <form className="panel flex min-w-0 flex-col gap-2 p-2 sm:flex-row sm:items-center">
        {sisi === "keluar" ? <input type="hidden" name="rak" value="keluar" /> : null}
        <input
          name="q"
          defaultValue={query}
          placeholder="Cari perihal, nomor…"
          className="h-11 min-w-0 w-full flex-1 rounded-xl border-0 bg-transparent px-3 text-sm outline-none"
        />
        <button
          type="submit"
          className="h-11 w-full shrink-0 rounded-xl bg-[var(--mist)] px-4 text-sm font-semibold sm:w-auto"
        >
          Cari
        </button>
      </form>

      <section className="grid min-w-0 grid-cols-2 gap-2">
        {(
          [
            { id: "masuk" as const, label: "Masuk", hint: "Selesai" },
            { id: "keluar" as const, label: "Keluar", hint: "TTD / terbit" },
          ] as const
        ).map((tray) => {
          const aktif = sisi === tray.id;
          return (
            <Link
              key={tray.id}
              href={hrefFor({ sisi: tray.id })}
              className={`min-w-0 rounded-xl border px-2.5 py-3 transition sm:px-3 ${
                aktif
                  ? "border-[var(--brand-deep)] bg-[var(--brand-deep)] text-white"
                  : "border-[var(--line)] bg-white hover:border-[var(--brand)]"
              }`}
            >
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <p
                  className={`truncate text-sm font-semibold ${aktif ? "text-white" : "text-[var(--ink)]"}`}
                >
                  {tray.label}
                </p>
                <p className="shrink-0 text-lg font-bold tabular-nums sm:text-xl">{counts[tray.id]}</p>
              </div>
              <p
                className={`mt-0.5 break-words text-[11px] leading-snug ${aktif ? "text-white/75" : "text-[var(--muted)]"}`}
              >
                {tray.hint}
              </p>
            </Link>
          );
        })}
      </section>

      <section className="min-w-0 space-y-2">
        <div className="flex min-w-0 items-baseline justify-between gap-2 px-0.5">
          <h2 className="min-w-0 truncate text-base font-semibold sm:text-lg">
            {sisi === "masuk" ? "Surat masuk" : "Surat keluar"}
          </h2>
          <p className="shrink-0 text-[11px] text-[var(--muted)]">{rows.length} berkas</p>
        </div>
        <ul className="min-w-0 rounded-xl border border-[var(--line)] bg-white">
          {rows.map((s) => {
            const needDistribusi = sisi === "keluar" && s.status === "terbit";
            const statusText =
              s.status === "terbit"
                ? "Siap kirim"
                : s.status === "arsip"
                  ? "Arsip"
                  : statusLabel(s.status);
            return (
              <li key={s.id} className="border-b border-[var(--line)] last:border-0">
                <Link
                  href={`${detailBase}/${s.id}`}
                  className="flex min-w-0 flex-col gap-2 px-3 py-3 transition hover:bg-[var(--mist)]"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold leading-snug text-[var(--ink)]">
                      {s.perihal}
                    </p>
                    <p className="mt-0.5 break-all text-xs text-[var(--muted)]">
                      {s.kode_tracking ?? s.nomor_surat}
                      {s.asal_tujuan ? ` · ${s.asal_tujuan}` : ""}
                    </p>
                    {needDistribusi ? (
                      <p className="mt-1 text-[11px] font-semibold text-teal-800">Siap dikirim</p>
                    ) : null}
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="text-[11px] font-medium text-[var(--muted)]">
                      {sisi === "keluar"
                        ? formatDateTime(s.updated_at ?? s.tanggal_surat)
                        : formatDate(s.tanggal_surat)}
                    </p>
                    <span className="rounded-md bg-[var(--mist)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--brand-deep)]">
                      {statusText}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
          {rows.length === 0 ? (
            <li className="px-3 py-10 text-center text-sm text-[var(--muted)]">
              Belum ada arsip di sisi ini.
            </li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
