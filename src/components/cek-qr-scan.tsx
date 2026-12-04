"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

function tokenFromQrText(raw: string): string | null {
  const text = raw.trim();
  try {
    const u = new URL(text);
    const m = u.pathname.match(/\/verifikasi\/([a-f0-9]{16,64})/i);
    if (m?.[1]) return m[1];
  } catch {
    /* bukan URL */
  }
  const m2 = text.match(/\/verifikasi\/([a-f0-9]{16,64})/i);
  if (m2?.[1]) return m2[1];
  if (/^[a-f0-9]{32,64}$/i.test(text)) return text;
  return null;
}

/** Pindai QR pada surat keluar → buka /verifikasi/{token}. */
export function CekQrScan() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [supported, setSupported] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const BD = typeof window !== "undefined" ? (window as Window & { BarcodeDetector?: unknown }).BarcodeDetector : undefined;
    if (!BD) setSupported(false);
    return () => stopCamera();
  }, []);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  }

  function goVerify(token: string) {
    stopCamera();
    router.push(`/verifikasi/${token}`);
  }

  async function startCamera() {
    setError(null);
    const BD = (window as Window & { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (s: ImageBitmapSource) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    if (!BD) {
      setSupported(false);
      setError("Browser ini belum mendukung pemindai QR. Pakai Chrome/Edge di HP, atau unggah foto QR / PDF surat.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      setScanning(true);

      const detector = new BD({ formats: ["qr_code"] });
      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          if (videoRef.current.readyState >= 2) {
            const codes = await detector.detect(videoRef.current);
            for (const c of codes) {
              const token = tokenFromQrText(c.rawValue);
              if (token) {
                goVerify(token);
                return;
              }
            }
          }
        } catch {
          /* frame gagal — lanjut */
        }
        if (streamRef.current) requestAnimationFrame(() => void tick());
      };
      requestAnimationFrame(() => void tick());
    } catch {
      setError("Kamera tidak bisa dibuka. Izinkan akses kamera, atau unggah foto QR / PDF surat.");
      stopCamera();
    }
  }

  async function onQrImage(file: File | undefined) {
    if (!file) return;
    setError(null);
    const BD = (window as Window & { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (s: ImageBitmapSource) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    if (!BD) {
      setError("Browser tidak mendukung baca QR dari foto. Unggah PDF surat di tab Upload.");
      return;
    }
    try {
      const bmp = await createImageBitmap(file);
      const detector = new BD({ formats: ["qr_code"] });
      const codes = await detector.detect(bmp);
      bmp.close();
      for (const c of codes) {
        const token = tokenFromQrText(c.rawValue);
        if (token) {
          goVerify(token);
          return;
        }
      }
      setError("QR tidak terbaca atau bukan QR surat fakultas. Pastikan foto jelas, atau unggah PDF surat.");
    } catch {
      setError("Gagal membaca foto QR.");
    }
  }

  return (
    <div className="space-y-3 rounded-2xl bg-white p-5 shadow-xl">
      <p className="text-sm text-stone-600">
        Arahkan kamera ke <b>barcode/QR</b> pada surat keluar. Tidak perlu mengetik kode — penerima hanya
        punya surat dan QR-nya.
      </p>

      <div className="overflow-hidden rounded-xl bg-stone-900">
        <video ref={videoRef} playsInline muted className="mx-auto max-h-72 w-full object-cover" />
        {!scanning ? (
          <div className="flex h-48 items-center justify-center px-4 text-center text-sm text-white/70">
            {supported ? "Kamera siap — ketuk mulai pindai" : "Pemindai kamera tidak tersedia di browser ini"}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        {!scanning ? (
          <Button type="button" onClick={() => void startCamera()} className="flex-1">
            Mulai pindai QR
          </Button>
        ) : (
          <Button type="button" variant="secondary" onClick={stopCamera} className="flex-1">
            Hentikan kamera
          </Button>
        )}
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-stone-500">Atau unggah foto QR</label>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="block w-full text-sm"
          onChange={(e) => void onQrImage(e.target.files?.[0])}
        />
      </div>

      {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p> : null}

      <p className="text-xs text-stone-500">
        Tip: di banyak HP, aplikasi kamera bawaan juga bisa membuka QR surat langsung ke halaman verifikasi.
      </p>
    </div>
  );
}
