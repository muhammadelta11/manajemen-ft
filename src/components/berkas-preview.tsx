"use client";

import { useEffect, useState } from "react";

/** Pratinjau berkas: PDF kampus (gambar) lewat /halaman, fallback iframe PDF. */
export function BerkasPreview({
  suratId,
  mime,
  /** true = tampilkan PDF bertanda (arsip keluar), bukan berkas pra-TTD */
  final = false,
}: {
  suratId: string;
  mime: string | null;
  final?: boolean;
}) {
  const berkasUrl = `/api/surat/${suratId}/berkas${final ? "?final=1" : ""}`;
  const [src, setSrc] = useState<string | null>(null);
  const [mode, setMode] = useState<"image" | "pdf" | "error" | "loading">("loading");
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let blobUrl: string | null = null;

    (async () => {
      setMode("loading");
      setErrorText(null);

      // PDF bertanda: langsung iframe (sudah ada QR/paraf), jangan pakai halaman pra-TTD
      if (final) {
        try {
          const raw = await fetch(berkasUrl, { method: "GET" });
          if (cancelled) return;
          if (!raw.ok) {
            const text = await raw.text();
            setErrorText(text.slice(0, 200) || "Berkas bertanda tidak bisa dibaca.");
            setMode("error");
            return;
          }
          setSrc(berkasUrl);
          setMode("pdf");
        } catch {
          if (!cancelled) {
            setSrc(berkasUrl);
            setMode("pdf");
          }
        }
        return;
      }

      if (mime?.startsWith("image/")) {
        if (!cancelled) {
          setSrc(berkasUrl);
          setMode("image");
        }
        return;
      }

      try {
        const res = await fetch(`/api/surat/${suratId}/halaman?page=-1`);
        if (cancelled) return;

        if (res.ok && res.status !== 204) {
          const blob = await res.blob();
          blobUrl = URL.createObjectURL(blob);
          setSrc(blobUrl);
          setMode("image");
          return;
        }

        const raw = await fetch(berkasUrl, { method: "GET" });
        if (cancelled) return;
        if (!raw.ok) {
          const text = await raw.text();
          setErrorText(text.slice(0, 200) || "Berkas surat tidak bisa dibaca.");
          setMode("error");
          return;
        }

        setSrc(berkasUrl);
        setMode("pdf");
      } catch {
        if (!cancelled) {
          setSrc(berkasUrl);
          setMode("pdf");
        }
      }
    })();

    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [suratId, mime, berkasUrl, final]);

  if (mode === "loading") {
    return (
      <div className="flex h-[70vh] items-center justify-center text-sm text-stone-500">
        Memuat berkas…
      </div>
    );
  }

  if (mode === "error") {
    return (
      <div className="flex h-[40vh] flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-sm font-medium text-rose-800">{errorText || "Dokumen gagal dimuat."}</p>
        <a href={berkasUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-teal-800 underline">
          Buka / unduh di tab baru
        </a>
      </div>
    );
  }

  if (mode === "image" && src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="Berkas surat" className="mx-auto max-h-[70vh] w-auto object-contain" />
    );
  }

  return (
    <iframe title="Pratinjau berkas surat" src={src ?? berkasUrl} className="h-[70vh] w-full bg-white" />
  );
}
