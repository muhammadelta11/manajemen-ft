"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type ExportResult = { filename: string; base64: string; mime?: string };
type Exporter = (from: string, to: string) => Promise<ExportResult>;

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}

function preset(kind: "minggu" | "bulan" | "tahun") {
  const now = new Date();
  const to = iso(now);
  const start = new Date(now);
  if (kind === "minggu") start.setDate(now.getDate() - 7);
  if (kind === "bulan") start.setMonth(now.getMonth() - 1);
  if (kind === "tahun") start.setFullYear(now.getFullYear() - 1);
  return { from: iso(start), to };
}

export function ExportForm({
  label,
  exporter,
  pdfExporter,
}: {
  label: string;
  exporter: Exporter;
  pdfExporter?: Exporter;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function applyPreset(kind: "minggu" | "bulan" | "tahun") {
    const p = preset(kind);
    setFrom(p.from);
    setTo(p.to);
  }

  function runExport(fn: Exporter) {
    setError(null);
    if (!from || !to) {
      setError("Isi rentang tanggal atau pilih periode.");
      return;
    }
    start(async () => {
      try {
        const result = await fn(from, to);
        const bytes = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: result.mime ?? "application/octet-stream" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = result.filename;
        a.click();
        URL.revokeObjectURL(url);
      } catch {
        setError("Gagal mengekspor.");
      }
    });
  }

  return (
    <div className="rounded-xl border border-stone-200 bg-white/80 p-5">
      <h2 className="font-display text-xl">{label}</h2>

      <div className="mt-3 flex flex-wrap gap-2">
        {(["minggu", "bulan", "tahun"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => applyPreset(k)}
            className="rounded-lg border border-stone-300 px-3 py-1 text-xs font-semibold capitalize hover:bg-stone-100"
          >
            {k === "minggu" ? "1 Minggu" : k === "bulan" ? "1 Bulan" : "1 Tahun"}
          </button>
        ))}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Dari</Label>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Sampai</Label>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" onClick={() => runExport(exporter)} disabled={pending} aria-busy={pending}>
          {pending ? (
            <>
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
              Menyiapkan…
            </>
          ) : (
            "Unduh Excel"
          )}
        </Button>
        {pdfExporter ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => runExport(pdfExporter)}
            disabled={pending}
            aria-busy={pending}
          >
            Unduh PDF
          </Button>
        ) : null}
      </div>
    </div>
  );
}
