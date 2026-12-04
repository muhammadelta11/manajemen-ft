"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { saveParafMarkAction } from "@/app/actions/paraf";
import { Button } from "@/components/ui/button";

/** Jadikan piksel hampir putih transparan (agar paraf lama ikut bersih saat simpan ulang). */
function stripWhiteToAlpha(canvas: HTMLCanvasElement): string {
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas.toDataURL("image/png");
  const { width, height } = canvas;
  const src = ctx.getImageData(0, 0, width, height);
  const d = src.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!;
    const g = d[i + 1]!;
    const b = d[i + 2]!;
    const a = d[i + 3]!;
    if (a === 0) continue;
    // putih / abu sangat terang → transparan
    if (r >= 240 && g >= 240 && b >= 240) {
      d[i + 3] = 0;
    }
  }
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const octx = out.getContext("2d")!;
  octx.putImageData(src, 0, 0);
  return out.toDataURL("image/png");
}

export function ParafPad({ initialPng }: { initialPng: string | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (initialPng) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = `data:image/png;base64,${initialPng}`;
    }
  }, [initialPng]);

  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * canvas.width,
      y: ((e.clientY - r.top) / r.height) * canvas.height,
    };
  }

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    drawing.current = true;
    canvasRef.current?.setPointerCapture(e.pointerId);
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  function up() {
    drawing.current = false;
  }

  function clear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setSaved(false);
  }

  function save() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setError(null);
    setSaved(false);
    const data = stripWhiteToAlpha(canvas);
    start(async () => {
      try {
        await saveParafMarkAction(data);
        setSaved(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal menyimpan paraf.");
      }
    });
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-600">
        Coret tanda paraf Anda. Latar transparan — hanya goresan yang dicap ke surat.
      </p>
      <canvas
        ref={canvasRef}
        width={560}
        height={160}
        className="w-full max-w-xl touch-none rounded-lg border border-stone-300"
        style={{
          backgroundImage:
            "linear-gradient(45deg,#e7e5e4 25%,transparent 25%),linear-gradient(-45deg,#e7e5e4 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e7e5e4 75%),linear-gradient(-45deg,transparent 75%,#e7e5e4 75%)",
          backgroundSize: "12px 12px",
          backgroundPosition: "0 0,0 6px,6px -6px,-6px 0",
          backgroundColor: "#fafaf9",
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
      />
      <div className="flex gap-2">
        <Button type="button" onClick={save} disabled={pending}>
          {pending ? "Menyimpan…" : "Simpan paraf"}
        </Button>
        <Button type="button" variant="secondary" onClick={clear}>
          Ulang
        </Button>
      </div>
      {saved ? <p className="text-sm text-emerald-800">Paraf tersimpan (latar transparan).</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
