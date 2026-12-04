"use client";

import { useMemo, useState } from "react";
import type { QrLayout } from "@/lib/dokumen-integritas";
import { DEFAULT_QR_LAYOUT } from "@/lib/dokumen-integritas";
import { Label } from "@/components/ui/label";

export function QrLayoutPanel({ initial }: { initial?: Partial<QrLayout> | null }) {
  const [layout, setLayout] = useState<QrLayout>({
    ...DEFAULT_QR_LAYOUT,
    ...initial,
  });

  const preview = useMemo(() => {
    const size = Math.max(24, (layout.sizePct / 100) * 220);
    return {
      left: `${layout.xPct}%`,
      top: `${layout.yPct}%`,
      width: size,
      height: size,
    };
  }, [layout]);

  function set<K extends keyof QrLayout>(key: K, value: QrLayout[K]) {
    setLayout((curr) => ({ ...curr, [key]: value }));
  }

  return (
    <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
      <div>
        <p className="text-sm font-semibold">Tata letak QR pada surat</p>
        <p className="text-xs text-stone-500">
          Hanya QR yang ditempel ke PDF. Pengaturan terakhir tersimpan untuk TTD berikutnya.
        </p>
      </div>

      <input type="hidden" name="qrPage" value={layout.page} />
      <input type="hidden" name="qrXPct" value={layout.xPct} />
      <input type="hidden" name="qrYPct" value={layout.yPct} />
      <input type="hidden" name="qrSizePct" value={layout.sizePct} />

      <div className="relative mx-auto aspect-[210/297] w-full max-w-[240px] overflow-hidden rounded-lg border border-stone-300 bg-stone-50">
        <div className="absolute inset-x-6 top-6 h-3 rounded bg-stone-200" />
        <div className="absolute inset-x-6 top-12 space-y-1.5">
          <div className="h-2 rounded bg-stone-200" />
          <div className="h-2 w-4/5 rounded bg-stone-200" />
          <div className="h-2 w-3/5 rounded bg-stone-200" />
        </div>
        <div
          className="absolute rounded-sm border-2 border-teal-700 bg-white shadow-sm"
          style={preview}
          title="Posisi QR"
        >
          <div className="flex h-full items-center justify-center bg-[repeating-linear-gradient(45deg,#0f766e_0_2px,#fff_2px_4px)] text-[8px] font-bold text-teal-900">
            QR
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="qrPageUi">Halaman</Label>
          <select
            id="qrPageUi"
            className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
            value={layout.page}
            onChange={(e) => set("page", Number(e.target.value))}
          >
            <option value={-1}>Halaman terakhir</option>
            <option value={0}>Halaman 1</option>
            <option value={1}>Halaman 2</option>
            <option value={2}>Halaman 3</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="qrSizeUi">Ukuran ({layout.sizePct}%)</Label>
          <input
            id="qrSizeUi"
            type="range"
            min={6}
            max={28}
            value={layout.sizePct}
            onChange={(e) => set("sizePct", Number(e.target.value))}
            className="w-full"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="qrXUi">Dari kiri ({layout.xPct}%)</Label>
          <input
            id="qrXUi"
            type="range"
            min={0}
            max={90}
            value={layout.xPct}
            onChange={(e) => set("xPct", Number(e.target.value))}
            className="w-full"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="qrYUi">Dari atas ({layout.yPct}%)</Label>
          <input
            id="qrYUi"
            type="range"
            min={0}
            max={90}
            value={layout.yPct}
            onChange={(e) => set("yPct", Number(e.target.value))}
            className="w-full"
          />
        </div>
      </div>
    </div>
  );
}
