"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { QrLayout } from "@/lib/dokumen-integritas";
import { DEFAULT_PARAF_LAYOUT, DEFAULT_QR_LAYOUT } from "@/lib/dokumen-integritas";
import { Label } from "@/components/ui/label";

export type OverlayMark = {
  id: string;
  label: string;
  layout: QrLayout;
  /** PNG base64 tanpa prefix data: — untuk paraf */
  imagePng?: string | null;
  kind: "qr" | "paraf";
};

type Props = {
  fieldPrefix: "qr" | "paraf";
  title: string;
  hint: string;
  initial?: Partial<QrLayout> | null;
  suratId?: string | null;
  berkasUrl?: string | null;
  mime?: string | null;
  /** Pratinjau isi kotak aktif (paraf PNG) */
  markPreviewPng?: string | null;
  markKind?: "qr" | "paraf";
  /** Tanda lain yang sudah ditempatkan (mis. paraf saat Dekan atur QR) */
  overlays?: OverlayMark[];
};

export function StampLayoutPanel({
  fieldPrefix,
  title,
  hint,
  initial,
  suratId,
  berkasUrl,
  mime,
  markPreviewPng,
  markKind = "qr",
  overlays = [],
}: Props) {
  const defaults = markKind === "paraf" ? DEFAULT_PARAF_LAYOUT : DEFAULT_QR_LAYOUT;
  const [layout, setLayout] = useState<QrLayout>({
    ...defaults,
    ...initial,
  });
  const [mode, setMode] = useState<"scroll" | "geser">("geser");
  const [pageCount, setPageCount] = useState(1);
  const [pageImage, setPageImage] = useState<string | null>(null);
  const [usePdfFrame, setUsePdfFrame] = useState(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const blobUrlRef = useRef<string | null>(null);

  const isImage = Boolean(mime?.startsWith("image/"));

  const activePageIndex = useMemo(() => {
    if (layout.page < 0) return Math.max(0, pageCount - 1);
    return Math.min(Math.max(0, layout.page), Math.max(0, pageCount - 1));
  }, [layout.page, pageCount]);

  useEffect(() => {
    if (!berkasUrl && !suratId) {
      setPageImage(null);
      return;
    }

    let cancelled = false;

    (async () => {
      setLoadingPage(true);
      setLoadError(null);
      setUsePdfFrame(false);
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }

      try {
        if (isImage && berkasUrl) {
          if (cancelled) return;
          setPageImage(berkasUrl);
          setPageCount(1);
          return;
        }

        const id =
          suratId ||
          (berkasUrl?.match(/\/api\/surat\/([^/]+)\/berkas/) ?? [])[1] ||
          null;

        if (id) {
          const pageQ = layout.page < 0 ? -1 : activePageIndex;
          const res = await fetch(`/api/surat/${id}/halaman?page=${pageQ}`);
          const countHdr = res.headers.get("X-Page-Count");
          if (countHdr) setPageCount(Math.max(1, Number(countHdr) || 1));

          if (res.status === 204 || res.headers.get("X-Preview-Mode") === "pdf") {
            if (cancelled) return;
            setUsePdfFrame(true);
            setPageImage(null);
            return;
          }

          if (res.ok) {
            const blob = await res.blob();
            if (cancelled) return;
            const url = URL.createObjectURL(blob);
            blobUrlRef.current = url;
            setPageImage(url);
            setUsePdfFrame(false);
            return;
          }
        }

        // Fallback: tampilkan PDF di iframe
        if (cancelled) return;
        setUsePdfFrame(Boolean(berkasUrl));
        setPageImage(null);
      } catch (e) {
        if (!cancelled) {
          setLoadError(e instanceof Error ? e.message : "Pratinjau gagal");
          setUsePdfFrame(Boolean(berkasUrl));
          setPageImage(null);
        }
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    })();

    return () => {
      cancelled = true;
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, [berkasUrl, suratId, isImage, activePageIndex, layout.page]);

  function set<K extends keyof QrLayout>(key: K, value: QrLayout[K]) {
    setLayout((curr) => ({ ...curr, [key]: value }));
  }

  function onPointerDown(e: React.PointerEvent) {
    if (mode !== "geser" || !stageRef.current) return;
    e.preventDefault();
    dragging.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    moveTo(e.clientX, e.clientY);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!dragging.current || mode !== "geser") return;
    moveTo(e.clientX, e.clientY);
  }

  function onPointerUp() {
    dragging.current = false;
  }

  function moveTo(clientX: number, clientY: number) {
    const box = stageRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return;
    const xPct = Math.min(90, Math.max(0, ((clientX - box.left) / box.width) * 100));
    const yPct = Math.min(90, Math.max(0, ((clientY - box.top) / box.height) * 100));
    setLayout((curr) => ({ ...curr, xPct: Math.round(xPct), yPct: Math.round(yPct) }));
  }

  const pageOptions = useMemo(() => {
    const opts = [{ value: -1, label: "Halaman terakhir" }];
    for (let i = 0; i < Math.min(pageCount, 8); i++) {
      opts.push({ value: i, label: `Halaman ${i + 1}` });
    }
    return opts;
  }, [pageCount]);

  const pdfSrc = useMemo(() => {
    if (!berkasUrl || isImage) return null;
    if (layout.page < 0) return berkasUrl;
    return `${berkasUrl}#page=${layout.page + 1}`;
  }, [berkasUrl, isImage, layout.page]);

  return (
    <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-stone-500">{hint}</p>
      </div>

      <input type="hidden" name={`${fieldPrefix}Page`} value={layout.page} />
      <input type="hidden" name={`${fieldPrefix}XPct`} value={layout.xPct} />
      <input type="hidden" name={`${fieldPrefix}YPct`} value={layout.yPct} />
      <input type="hidden" name={`${fieldPrefix}SizePct`} value={layout.sizePct} />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode("scroll")}
          className={`h-9 rounded-lg px-3 text-sm font-medium ${
            mode === "scroll"
              ? "bg-teal-800 text-white"
              : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
          }`}
        >
          Lihat surat
        </button>
        <button
          type="button"
          onClick={() => setMode("geser")}
          className={`h-9 rounded-lg px-3 text-sm font-medium ${
            mode === "geser"
              ? "bg-teal-800 text-white"
              : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
          }`}
        >
          Geser tanda
        </button>
      </div>

      <div
        ref={stageRef}
        className="relative mx-auto w-full max-w-xl overflow-hidden rounded-lg border border-stone-300 bg-stone-200 shadow-inner"
        style={{ aspectRatio: pageImage || usePdfFrame ? undefined : "210/297" }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {loadingPage ? (
          <div className="flex aspect-[210/297] items-center justify-center text-sm text-stone-500">
            Memuat halaman…
          </div>
        ) : pageImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pageImage}
            alt="Pratinjau halaman surat"
            className={`block h-auto w-full select-none ${mode === "geser" ? "pointer-events-none" : ""}`}
            draggable={false}
          />
        ) : usePdfFrame && pdfSrc ? (
          <iframe
            key={pdfSrc}
            title="Pratinjau surat"
            src={pdfSrc}
            className={`aspect-[210/297] w-full border-0 bg-white ${
              mode === "geser" ? "pointer-events-none" : ""
            }`}
          />
        ) : (
          <div className="aspect-[210/297] bg-stone-50 p-6 text-center text-xs text-stone-500">
            {loadError ?? (berkasUrl ? "Pratinjau tidak tersedia" : "Berkas belum ada")}
          </div>
        )}

        {overlays
          .filter((o) => {
            // Tampilkan semua paraf di halaman aktif; page=-1 = halaman terakhir.
            const oi = o.layout.page < 0 ? Math.max(0, pageCount - 1) : o.layout.page;
            return oi === activePageIndex;
          })
          .map((o) => (
            <MarkBox
              key={o.id}
              layout={o.layout}
              kind={o.kind}
              label={o.label}
              imagePng={o.imagePng}
              interactive={false}
              emphasize
            />
          ))}

        {mode === "geser" ? (
          <div
            className="absolute inset-0 z-[5] cursor-crosshair"
            onPointerDown={onPointerDown}
            aria-hidden
          />
        ) : null}

        <MarkBox
          layout={layout}
          kind={markKind}
          label={markKind === "qr" ? "QR" : "Paraf"}
          imagePng={markPreviewPng}
          interactive={mode === "geser"}
          onPointerDown={mode === "geser" ? onPointerDown : undefined}
        />
      </div>

      <p className="text-xs text-stone-500">
        {mode === "scroll"
          ? "Mode lihat: scroll halaman bila perlu. Klik «Geser tanda» untuk memindahkan kotak."
          : "Mode geser: tarik kotak atau klik di halaman. Posisi & ukuran = yang akan dicap ke PDF."}
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${fieldPrefix}PageUi`}>Halaman</Label>
          <select
            id={`${fieldPrefix}PageUi`}
            className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
            value={layout.page}
            onChange={(e) => set("page", Number(e.target.value))}
          >
            {pageOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${fieldPrefix}SizeUi`}>Lebar ({layout.sizePct}%)</Label>
          <input
            id={`${fieldPrefix}SizeUi`}
            type="range"
            min={6}
            max={36}
            value={layout.sizePct}
            onChange={(e) => set("sizePct", Number(e.target.value))}
            className="w-full"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${fieldPrefix}XUi`}>Dari kiri ({layout.xPct}%)</Label>
          <input
            id={`${fieldPrefix}XUi`}
            type="range"
            min={0}
            max={90}
            value={layout.xPct}
            onChange={(e) => set("xPct", Number(e.target.value))}
            className="w-full"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${fieldPrefix}YUi`}>Dari atas ({layout.yPct}%)</Label>
          <input
            id={`${fieldPrefix}YUi`}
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

function MarkBox({
  layout,
  kind,
  label,
  imagePng,
  interactive,
  onPointerDown,
  emphasize = false,
}: {
  layout: QrLayout;
  kind: "qr" | "paraf";
  label: string;
  imagePng?: string | null;
  interactive: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  emphasize?: boolean;
}) {
  const style: React.CSSProperties = {
    left: `${layout.xPct}%`,
    top: `${layout.yPct}%`,
    width: `${layout.sizePct}%`,
  };

  if (kind === "paraf" && imagePng) {
    return (
      <div
        className={`absolute z-10 ${emphasize ? "rounded-sm ring-2 ring-amber-500/70 ring-offset-1" : ""} ${
          interactive ? "cursor-grab active:cursor-grabbing" : "pointer-events-none"
        }`}
        style={style}
        title={interactive ? "Geser untuk memindahkan" : `Paraf: ${label}`}
        onPointerDown={onPointerDown}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`data:image/png;base64,${imagePng}`}
          alt={label}
          className="h-auto w-full object-contain"
          draggable={false}
        />
        {emphasize ? (
          <span className="absolute -top-5 left-0 rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            {label}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={`absolute z-10 aspect-square rounded-sm border-2 shadow-md ${
        kind === "qr"
          ? "border-teal-700 bg-white/90"
          : "border-amber-700 bg-amber-50/90"
      } ${interactive ? "cursor-grab active:cursor-grabbing" : "pointer-events-none opacity-80"}`}
      style={style}
      onPointerDown={onPointerDown}
      title={interactive ? "Geser untuk memindahkan" : label}
    >
      <div
        className={`flex h-full items-center justify-center text-[10px] font-bold ${
          kind === "qr"
            ? "bg-[repeating-linear-gradient(45deg,#0f766e_0_2px,#fff_2px_4px)] text-teal-900"
            : "text-amber-900"
        }`}
      >
        {label}
      </div>
    </div>
  );
}

/** @deprecated gunakan StampLayoutPanel */
export { StampLayoutPanel as QrLayoutPanel };
