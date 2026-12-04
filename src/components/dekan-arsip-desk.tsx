import Link from "next/link";
import { formatDate } from "@/lib/utils";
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
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Dekan</p>
        <h1 className="font-display text-3xl">Arsip</h1>
        <p className="text-sm text-[var(--muted)]">
          Surat yang sudah lewat meja Anda — disposisi masuk dan dokumen yang disahkan.
        </p>
      </div>

      <form className="panel flex gap-2 p-2">
        {sisi === "keluar" ? <input type="hidden" name="rak" value="keluar" /> : null}
        <input
          name="q"
          defaultValue={query}
          placeholder="Cari perihal, nomor, atau asal/tujuan…"
          className="h-11 flex-1 rounded-xl border-0 bg-transparent px-3 text-sm outline-none"
        />
        <button type="submit" className="h-11 rounded-xl bg-[var(--mist)] px-4 text-sm font-semibold">
          Cari
        </button>
      </form>

      <section className="grid gap-3 sm:grid-cols-2">
        {(
          [
            { id: "masuk" as const, label: "Surat masuk", hint: "Sudah didisposisi / selesai" },
            { id: "keluar" as const, label: "Surat keluar", hint: "Sudah disahkan / terbit" },
          ] as const
        ).map((tray) => {
          const aktif = sisi === tray.id;
          return (
            <Link
              key={tray.id}
              href={hrefFor({ sisi: tray.id })}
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
              <p className="mt-2 text-3xl font-bold tabular-nums">{counts[tray.id]}</p>
              <p className={`mt-1 text-sm ${aktif ? "text-white/80" : "text-[var(--muted)]"}`}>{tray.hint}</p>
            </Link>
          );
        })}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-display text-2xl">{sisi === "masuk" ? "Surat masuk" : "Surat keluar"}</h2>
          <p className="text-sm text-[var(--muted)]">{rows.length} berkas</p>
        </div>
        <ul className="space-y-2">
          {rows.map((s) => (
            <li key={s.id}>
              <Link href={`/surat/${s.id}`} className="panel block p-4 transition hover:border-[var(--brand)]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold">{s.perihal}</p>
                    <p className="text-sm text-[var(--muted)]">
                      {sisi === "masuk" ? "Dari" : "Kepada"} {s.asal_tujuan || "—"} · {formatDate(s.tanggal_surat)}
                    </p>
                    <p className="font-mono text-xs text-[var(--muted)]">{s.kode_tracking ?? s.nomor_surat}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[var(--mist)] px-2.5 py-1 text-xs font-semibold">
                    {statusLabel(s.status)}
                  </span>
                </div>
              </Link>
            </li>
          ))}
          {rows.length === 0 ? (
            <li className="panel p-6 text-sm text-[var(--muted)]">Belum ada arsip di sisi ini.</li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
