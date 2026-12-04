import Link from "next/link";
import { formatDate } from "@/lib/utils";
import { statusLabel } from "@/lib/surat-flow";

export type DekanKotak = "aksi" | "disposisi" | "pengesahan";

export type DekanSuratRow = {
  id: string;
  nomor_surat: string;
  kode_tracking: string | null;
  jenis_surat: string;
  perihal: string;
  tanggal_surat: string;
  status: string;
  asal_tujuan: string;
};

const TRAY: {
  id: DekanKotak;
  label: string;
  hint: string;
}[] = [
  { id: "aksi", label: "Perlu tindakan", hint: "Disposisi atau tanda tangan" },
  { id: "disposisi", label: "Disposisi masuk", hint: "Tunggu arahan Anda" },
  { id: "pengesahan", label: "Pengesahan keluar", hint: "Siap ditandatangani" },
];

function aksiLabel(status: string) {
  if (status === "menunggu_dekan") return "Disposisi";
  if (status === "pengesahan_dekan") return "Tanda tangan";
  return statusLabel(status);
}

function aksiTone(status: string) {
  if (status === "menunggu_dekan") return "bg-amber-100 text-amber-950";
  if (status === "pengesahan_dekan") return "bg-teal-100 text-teal-950";
  return "bg-[var(--mist)] text-[var(--ink)]";
}

export function DekanSuratDesk({
  box,
  query,
  counts,
  rows,
}: {
  box: DekanKotak;
  query?: string;
  counts: Record<DekanKotak, number>;
  rows: DekanSuratRow[];
}) {
  function hrefFor(next: { kotak?: DekanKotak; q?: string }) {
    const params = new URLSearchParams();
    const nextKotak = next.kotak ?? box;
    if (nextKotak !== "aksi") params.set("kotak", nextKotak);
    const q = next.q === undefined ? query : next.q;
    if (q) params.set("q", q);
    const text = params.toString();
    return text ? `/surat?${text}` : "/surat";
  }

  const judul = TRAY.find((t) => t.id === box)?.label ?? "Perlu tindakan";

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Dekan</p>
        <h1 className="font-display text-3xl">Meja persuratan</h1>
        <p className="text-sm text-[var(--muted)]">
          Hanya surat yang butuh disposisi atau pengesahan Anda.
        </p>
      </div>

      <form className="panel flex gap-2 p-2">
        {box !== "aksi" ? <input type="hidden" name="kotak" value={box} /> : null}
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

      <section className="grid gap-3 sm:grid-cols-3">
        {TRAY.map((tray) => {
          const aktif = box === tray.id;
          return (
            <Link
              key={tray.id}
              href={hrefFor({ kotak: tray.id })}
              className={`rounded-2xl border p-4 transition ${
                aktif
                  ? "border-[var(--brand-deep)] bg-[var(--brand-deep)] text-white shadow-sm"
                  : "border-[var(--line)] bg-white hover:border-[var(--brand)]"
              }`}
            >
              <p className={`text-xs font-semibold uppercase tracking-[0.12em] ${aktif ? "text-white/70" : "text-[var(--muted)]"}`}>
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
          <h2 className="font-display text-2xl">{judul}</h2>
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
                      {s.jenis_surat === "masuk" ? "Dari" : "Kepada"} {s.asal_tujuan || "—"} ·{" "}
                      {formatDate(s.tanggal_surat)}
                    </p>
                    <p className="font-mono text-xs text-[var(--muted)]">{s.kode_tracking ?? s.nomor_surat}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${aksiTone(s.status)}`}>
                    {aksiLabel(s.status)}
                  </span>
                </div>
              </Link>
            </li>
          ))}
          {rows.length === 0 ? (
            <li className="panel p-6 text-sm text-[var(--muted)]">Tidak ada surat di kotak ini.</li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}

export function parseDekanKotak(raw: string | undefined): DekanKotak {
  if (raw === "disposisi" || raw === "pengesahan") return raw;
  return "aksi";
}
