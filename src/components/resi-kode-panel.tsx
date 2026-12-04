"use client";

import { useState } from "react";
import Link from "next/link";

/** Resi kode pelacakan — untuk pengantar hardfile atau salin ulang di meja TU. */
export function ResiKodePanel({
  kode,
  nomorSurat,
  perihal,
  compact = false,
}: {
  kode: string;
  nomorSurat?: string;
  perihal?: string;
  compact?: boolean;
}) {
  const [tersalin, setTersalin] = useState(false);

  async function salin() {
    try {
      await navigator.clipboard.writeText(kode);
      setTersalin(true);
      setTimeout(() => setTersalin(false), 2000);
    } catch {
      const area = document.createElement("textarea");
      area.value = kode;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
      setTersalin(true);
      setTimeout(() => setTersalin(false), 2000);
    }
  }

  return (
    <section
      className={`rounded-2xl border border-teal-800/20 bg-teal-50/80 p-5 print:border print:bg-white ${
        compact ? "" : "space-y-3"
      }`}
    >
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-900/70">
          Kode pelacakan untuk pengantar
        </p>
        <p className="mt-1 font-mono text-2xl font-bold tracking-wide text-teal-950">{kode}</p>
        {!compact && perihal ? (
          <p className="mt-2 text-sm text-teal-950/80">
            {nomorSurat ? `${nomorSurat} · ` : ""}
            {perihal}
          </p>
        ) : null}
        <p className="mt-2 text-sm text-teal-900/80">
          Serahkan kode ini ke orang yang membawa surat. Mereka bisa cek status di{" "}
          <span className="font-semibold">/lacak</span> tanpa login.
        </p>
      </div>
      <div className="flex flex-wrap gap-2 print:hidden">
        <button
          type="button"
          onClick={() => void salin()}
          className="inline-flex h-10 items-center rounded-lg bg-teal-900 px-4 text-sm font-semibold text-white"
        >
          {tersalin ? "Tersalin" : "Salin kode"}
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex h-10 items-center rounded-lg border border-teal-800/30 bg-white px-4 text-sm font-semibold text-teal-950"
        >
          Cetak resi
        </button>
        <Link
          href={`/lacak?kode=${encodeURIComponent(kode)}`}
          target="_blank"
          className="inline-flex h-10 items-center rounded-lg border border-teal-800/30 bg-white px-4 text-sm font-semibold text-teal-950"
        >
          Buka /lacak
        </Link>
      </div>
    </section>
  );
}
