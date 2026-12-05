import Link from "next/link";
import { formatDate, formatDateTime } from "@/lib/utils";
import { statusLabel } from "@/lib/surat-flow";

export type DekanArsipSisi = "masuk" | "keluar";

export type DekanArsipRow = {
  id: string;
  nomor_surat: string;
  kode_tracking: string | null;
  perihal: string;
  tanggal_surat: string;
  status: string;
  asal_tujuan: string;
  updated_at?: string | null;
};

export function DekanArsipDesk({
  sisi,
  query,
  counts,
  rows,
}: {
  sisi: DekanArsipSisi;
  query?: string;
  counts: { masuk: number; keluar: number };
  rows: DekanArsipRow[];
}) {
  function hrefFor(next: { sisi?: DekanArsipSisi; q?: string }) {
    const params = new URLSearchParams();
    const nextSisi = next.sisi ?? sisi;
    if (nextSisi === "keluar") params.set("rak", "keluar");
    const q = next.q === undefined ? query : next.q;
    if (q) params.set("q", q);
    const text = params.toString();
    return text ? `/arsip?${text}` : "/arsip";
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Dekan</p>
        <h1 className="font-display text-3xl">Arsip</h1>
        <p className="text-sm text-[var(--muted)]">
          Surat yang sudah lewat meja Anda — tetap di menu arsip (bukan alur surat aktif).
        </p>
      </div>

      <form className="panel flex gap-2 p-2">
        {sisi === "keluar" ? <input type="hidden" name="rak" value="keluar" /> : null}
        <input
          name="q"
          defaultValue={query}
          placeholder="Cari perihal, nomor…"
          className="h-10 flex-1 rounded-xl border-0 bg-transparent px-3 text-sm outline-none"
        />
        <button type="submit" className="h-10 rounded-xl bg-[var(--mist)] px-4 text-sm font-semibold">
          Cari
        </button>
      </form>

      <section className="grid gap-2 sm:grid-cols-2">
        {(
          [
            { id: "masuk" as const, label: "Masuk", hint: "Sudah disposisi / selesai" },
            { id: "keluar" as const, label: "Keluar", hint: "Sudah disahkan / terbit" },
          ] as const
        ).map((tray) => {
          const aktif = sisi === tray.id;
          return (
            <Link
              key={tray.id}
              href={hrefFor({ sisi: tray.id })}
              className={`rounded-xl border px-3 py-3 transition ${
                aktif
                  ? "border-[var(--brand-deep)] bg-[var(--brand-deep)] text-white"
                  : "border-[var(--line)] bg-white hover:border-[var(--brand)]"
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <p className={`text-sm font-semibold ${aktif ? "text-white" : "text-[var(--ink)]"}`}>
                  {tray.label}
                </p>
                <p className="text-xl font-bold tabular-nums">{counts[tray.id]}</p>
              </div>
              <p className={`mt-0.5 text-xs ${aktif ? "text-white/75" : "text-[var(--muted)]"}`}>
                {tray.hint}
              </p>
            </Link>
          );
        })}
      </section>

      <section className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">
            {sisi === "masuk" ? "Surat masuk" : "Surat keluar"}
          </h2>
          <p className="text-xs text-[var(--muted)]">{rows.length} berkas · terbaru di atas</p>
        </div>
        <ul className="overflow-hidden rounded-xl border border-[var(--line)] bg-white">
          {rows.map((s) => (
            <li key={s.id} className="border-b border-[var(--line)] last:border-0">
              <Link
                href={`/arsip/${s.id}`}
                className="flex items-start justify-between gap-3 px-3 py-2.5 transition hover:bg-[var(--mist)]"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--ink)]">{s.perihal}</p>
                  <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
                    {s.kode_tracking ?? s.nomor_surat}
                    {s.asal_tujuan ? ` · ${s.asal_tujuan}` : ""}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[11px] font-medium text-[var(--muted)]">
                    {sisi === "keluar" ? "Keluar" : "Tgl"}{" "}
                    {sisi === "keluar"
                      ? formatDateTime(s.updated_at ?? s.tanggal_surat)
                      : formatDate(s.tanggal_surat)}
                  </p>
                  <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--brand-deep)]">
                    {statusLabel(s.status)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
          {rows.length === 0 ? (
            <li className="px-3 py-8 text-center text-sm text-[var(--muted)]">
              Belum ada arsip di sisi ini.
            </li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
