"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Check, FileSearch, Loader2, ShieldCheck, X } from "lucide-react";
import { cekDokumenUploadAction, type HasilCekDokumen } from "@/app/actions/cek-dokumen";
import { Button } from "@/components/ui/button";

const TONE: Record<string, string> = {
  identik: "text-emerald-700",
  teks_sah: "text-teal-800",
  teks_berubah: "text-rose-700",
  tidak_terbaca: "text-amber-800",
  belum_ditandatangani: "text-amber-800",
};

const SCAN_STEPS = [
  "Membaca PDF di memori",
  "Membandingkan sidik dokumen",
  "Memeriksa paraf Wakil Dekan",
  "Memeriksa tanda tangan Dekan",
] as const;

/** Penerima cukup unggah PDF — dicek di memori, tidak disimpan ke storage. */
export function CekUploadForm({ hiddenToken = "" }: { hiddenToken?: string }) {
  const [pending, start] = useTransition();
  const [hasil, setHasil] = useState<HasilCekDokumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [reveal, setReveal] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pending) return;
    setStep(0);
    setReveal(false);
    const timers = [450, 900, 1400, 1900].map((ms, i) =>
      window.setTimeout(() => setStep(i + 1), ms),
    );
    return () => timers.forEach(clearTimeout);
  }, [pending]);

  useEffect(() => {
    if (!hasil || pending) return;
    setStep(SCAN_STEPS.length);
    const t = window.setTimeout(() => setReveal(true), 380);
    return () => clearTimeout(t);
  }, [hasil, pending]);

  function onSubmit(formData: FormData) {
    setError(null);
    setHasil(null);
    setReveal(false);
    const f = formData.get("berkas");
    if (f instanceof File) setFileName(f.name);
    start(async () => {
      try {
        const out = await cekDokumenUploadAction(formData);
        setHasil(out);
      } catch (err) {
        setHasil(null);
        setError(err instanceof Error ? err.message : "Gagal memeriksa berkas.");
      }
    });
  }

  const scanning = pending || (hasil !== null && !reveal);
  const verdictOk =
    Boolean(hasil?.found) &&
    Boolean(hasil?.signatureOk) &&
    Boolean(hasil?.parafOk) &&
    (hasil?.integritas.tingkat === "identik" || hasil?.integritas.tingkat === "teks_sah");

  return (
    <div className="space-y-4">
      {!scanning && !reveal ? (
        <form action={onSubmit} className="space-y-3 rounded-2xl bg-white p-5 shadow-xl">
          <p className="text-sm text-stone-600">
            Unggah <b>PDF surat keluar</b> yang Anda terima. Sistem membandingkan sidik berkas &amp; tanda
            tangan — tanpa menyimpan file Anda.
          </p>
          <p className="rounded-xl bg-teal-50 px-3 py-2 text-xs leading-relaxed text-teal-900">
            <ShieldCheck className="mr-1 inline h-3.5 w-3.5 align-text-bottom" aria-hidden />
            File hanya dicek di memori server lalu dibuang. Tidak masuk storage / arsip.
          </p>
          {hiddenToken ? <input type="hidden" name="token" value={hiddenToken} /> : null}
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 py-8 transition hover:border-teal-500/50 hover:bg-teal-50/40">
            <FileSearch className="h-8 w-8 text-teal-700" aria-hidden />
            <span className="text-sm font-semibold text-stone-800">
              {fileName ?? "Pilih PDF surat"}
            </span>
            <span className="text-xs text-stone-500">PDF saja · tidak disimpan</span>
            <input
              ref={inputRef}
              name="berkas"
              type="file"
              accept=".pdf,application/pdf"
              required
              className="sr-only"
              onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
            />
          </label>
          <Button type="submit" className="w-full" disabled={pending}>
            Verifikasi berkas
          </Button>
        </form>
      ) : null}

      {scanning ? (
        <div className="overflow-hidden rounded-2xl bg-white p-6 shadow-xl" aria-live="polite">
          <div className="relative mx-auto mb-5 flex h-36 w-28 items-center justify-center">
            <div className="cek-ring-pulse absolute inset-0 rounded-2xl border-2 border-teal-400/40" />
            <div className="relative h-full w-full overflow-hidden rounded-xl border border-stone-200 bg-gradient-to-b from-stone-50 to-white shadow-inner">
              <div className="absolute inset-x-3 top-3 space-y-1.5 opacity-40">
                <div className="h-1.5 rounded bg-stone-300" />
                <div className="h-1.5 w-[80%] rounded bg-stone-300" />
                <div className="h-1.5 w-[55%] rounded bg-stone-300" />
                <div className="mt-4 h-1.5 rounded bg-stone-300" />
                <div className="h-1.5 w-[65%] rounded bg-stone-300" />
              </div>
              <div
                className="cek-scan-line pointer-events-none absolute inset-x-0 h-10 bg-gradient-to-b from-transparent via-teal-400/50 to-transparent"
                aria-hidden
              />
            </div>
          </div>
          <p className="text-center text-sm font-semibold text-[#0b3d4a]">
            {pending ? "Memverifikasi berkas…" : "Menyusun hasil…"}
          </p>
          <p className="mt-1 text-center text-xs text-stone-500">
            {fileName ?? "PDF"} · tidak disimpan ke storage
          </p>
          <ul className="mt-5 space-y-2.5">
            {SCAN_STEPS.map((label, i) => {
              const done = step > i;
              const active = step === i && pending;
              return (
                <li
                  key={label}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
                    done
                      ? "bg-teal-50 text-teal-900"
                      : active
                        ? "bg-stone-100 text-stone-800"
                        : "text-stone-400"
                  }`}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                    {done ? (
                      <Check className="cek-check-pop h-4 w-4 text-teal-700" aria-hidden />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-stone-300" />
                    )}
                  </span>
                  {label}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {error ? <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p> : null}

      {reveal && hasil ? (
        <div className="cek-result-in space-y-3 rounded-2xl bg-white p-6 shadow-xl">
          <div className="flex justify-center">
            <div
              className={`flex h-16 w-16 items-center justify-center rounded-full ${
                verdictOk
                  ? "bg-emerald-100 text-emerald-700"
                  : hasil.found
                    ? "bg-amber-100 text-amber-800"
                    : "bg-rose-100 text-rose-700"
              }`}
            >
              {verdictOk ? (
                <ShieldCheck className="cek-check-pop h-9 w-9" aria-hidden />
              ) : (
                <X className="cek-check-pop h-8 w-8" aria-hidden />
              )}
            </div>
          </div>

          {!hasil.found ? (
            <p className="text-center font-semibold text-rose-700">
              {hasil.pesan ?? "Surat keluar tidak dikenali dari berkas ini."}
            </p>
          ) : (
            <>
              <p
                className={`text-center text-lg font-bold ${TONE[hasil.integritas.tingkat] ?? "text-stone-800"}`}
              >
                {hasil.integritas.label}
              </p>
              <p className="text-center text-sm text-stone-600">{hasil.integritas.deskripsi}</p>
              <div className="rounded-xl bg-stone-50 px-4 py-3 text-center">
                <p className="font-medium text-stone-900">{hasil.perihal}</p>
                <p className="text-sm text-stone-500">{hasil.nomor}</p>
              </div>

              <ul className="space-y-2 text-sm">
                <li
                  className={`cek-check-pop flex items-start gap-2 rounded-xl px-3 py-2 ${
                    hasil.parafOk ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"
                  }`}
                  style={{ animationDelay: "80ms" }}
                >
                  {hasil.parafOk ? <Check className="mt-0.5 h-4 w-4 shrink-0" /> : <X className="mt-0.5 h-4 w-4 shrink-0" />}
                  <span>
                    Paraf Wakil Dekan
                    {hasil.parafOleh ? ` — ${hasil.parafOleh}` : ""}
                  </span>
                </li>
                <li
                  className={`cek-check-pop flex items-start gap-2 rounded-xl px-3 py-2 ${
                    hasil.signatureOk ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"
                  }`}
                  style={{ animationDelay: "160ms" }}
                >
                  {hasil.signatureOk ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <X className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span>
                    Tanda tangan Dekan
                    {hasil.penanda ? ` — ${hasil.penanda}` : ""}
                    {hasil.waktu ? ` · ${new Date(hasil.waktu).toLocaleString("id-ID")}` : ""}
                  </span>
                </li>
                <li
                  className="cek-check-pop rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-500"
                  style={{ animationDelay: "240ms" }}
                >
                  Berkas bit-identik: {hasil.integritas.fileCocok ? "ya" : "tidak"} · Teks sama:{" "}
                  {hasil.integritas.teksCocok === null
                    ? "tidak terukur"
                    : hasil.integritas.teksCocok
                      ? "ya"
                      : "tidak"}
                </li>
              </ul>

              {hasil.token ? (
                <Link
                  href={`/verifikasi/${hasil.token}`}
                  className="inline-flex w-full items-center justify-center rounded-xl bg-[#0b3d4a] px-4 py-2.5 text-sm font-semibold text-white"
                >
                  Buka halaman verifikasi / unduh asli
                </Link>
              ) : null}
            </>
          )}

          <Button
            type="button"
            variant="secondary"
            className="w-full"
            onClick={() => {
              setHasil(null);
              setReveal(false);
              setStep(0);
              setError(null);
              if (inputRef.current) inputRef.current.value = "";
              setFileName(null);
            }}
          >
            Cek berkas lain
          </Button>
        </div>
      ) : null}
    </div>
  );
}
