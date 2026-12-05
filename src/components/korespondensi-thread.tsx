import Link from "next/link";
import { statusLabel } from "@/lib/surat-flow";

export type ThreadItem = {
  id: string;
  jenis: "masuk" | "keluar";
  nomor: string;
  perihal: string;
  status: string;
  current?: boolean;
};

/** Riwayat korespondensi masuk ↔ keluar (relasi opsional balasan_dari_id). */
export function KorespondensiThread({ items }: { items: ThreadItem[] }) {
  if (items.length <= 1) return null;

  return (
    <section className="rounded-xl border border-[var(--line)] bg-white p-4 sm:p-5">
      <h2 className="text-base font-semibold text-[var(--ink)]">Riwayat korespondensi</h2>
      <p className="mt-0.5 text-xs text-[var(--muted)]">
        Surat masuk dan balasan keluar yang saling terkait (opsional).
      </p>
      <ol className="mt-3 space-y-2">
        {items.map((item, i) => (
          <li key={item.id}>
            <Link
              href={`/surat/${item.id}`}
              className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 transition hover:border-[var(--brand)] ${
                item.current
                  ? "border-[var(--brand-deep)] bg-[var(--mist)]"
                  : "border-[var(--line)] bg-[var(--surface)]"
              }`}
            >
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--brand-deep)] text-[11px] font-bold text-white">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--brand-deep)]">
                    {item.jenis === "masuk" ? "Masuk" : "Keluar (balasan)"}
                  </span>
                  {item.current ? (
                    <span className="text-[10px] font-semibold text-[var(--muted)]">sedang dibuka</span>
                  ) : null}
                </span>
                <span className="mt-0.5 block truncate text-sm font-semibold text-[var(--ink)]">
                  {item.perihal}
                </span>
                <span className="block truncate text-xs text-[var(--muted)]">
                  {item.nomor} · {statusLabel(item.status)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
