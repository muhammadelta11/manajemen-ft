"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, Check, FileSearch, Loader2, ShieldCheck, X } from "lucide-react";
import { cekDokumenUploadAction, type HasilCekDokumen } from "@/app/actions/cek-dokumen";
import { Button } from "@/components/ui/button";

const TONE: Record<string, string> = {
  identik: "text-emerald-800",
  teks_sah: "text-amber-800",
  teks_berubah: "text-rose-800",
  tidak_terbaca: "text-amber-800",
  belum_ditandatangani: "text-amber-800",
};

const PANEL: Record<string, string> = {
  identik: "border border-emerald-300 bg-emerald-50",
  teks_sah: "border border-amber-300 bg-amber-50",
  teks_berubah: "border border-rose-300 bg-rose-50",
  tidak_terbaca: "border border-amber-200 bg-amber-50/70",
  belum_ditandatangani: "border border-amber-200 bg-amber-50/70",
};

const ICON: Record<string, string> = {
  identik: "bg-emerald-100 text-emerald-700",
  teks_sah: "bg-amber-100 text-amber-800",
  teks_berubah: "bg-rose-100 text-rose-700",
  tidak_terbaca: "bg-amber-100 text-amber-800",
  belum_ditandatangani: "bg-amber-100 text-amber-800",
};

const SCAN_STEPS = ["Membaca berkas", "Mencocokkan arsip", "Membandingkan isi", "Memeriksa pengesahan"] as const;

/** Unggah PDF untuk cek keaslian isi. Berkas tidak disimpan. */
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
  const manipulasi = Boolean(hasil?.manipulasi);
  const tingkat = hasil?.integritas.tingkat ?? "";
  const murni = tingkat === "identik";
  const convert = tingkat === "teks_sah";
  const berubah = tingkat === "teks_berubah" || manipulasi;
  const verdictOk =
    Boolean(hasil?.found) &&
    !manipulasi &&
    Boolean(hasil?.signatureOk) &&
    Boolean(hasil?.parafOk) &&
    (murni || convert);

  return (
    <div className="space-y-4">
      {!scanning && !reveal ? (
        <form action={onSubmit} className="space-y-3 rounded-2xl bg-white p-5 shadow-xl">
          {hiddenToken ? <input type="hidden" name="token" value={hiddenToken} /> : null}
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 py-10 transition hover:border-teal-500/40 hover:bg-teal-50/30">
            <FileSearch className="h-8 w-8 text-teal-800" aria-hidden />
            <span className="text-sm font-semibold text-stone-800">{fileName ?? "Pilih berkas PDF"}</span>
            <span className="text-xs text-stone-500">Berkas tidak disimpan</span>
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
            Periksa keaslian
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
          <p className="text-center text-sm font-semibold text-[#0b3d4a]">Memeriksa dokumen…</p>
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
        <div
          className={`cek-result-in space-y-3 rounded-2xl p-6 shadow-xl ${
            !hasil.found
              ? "border border-rose-300 bg-rose-50"
              : manipulasi || berubah
                ? PANEL.teks_berubah
                : PANEL[tingkat] ?? "bg-white"
          }`}
        >
          <div className="flex justify-center">
            <div
              className={`flex h-14 w-14 items-center justify-center rounded-full ${
                !hasil.found
                  ? "bg-rose-100 text-rose-700"
                  : manipulasi || berubah
                    ? "bg-rose-700 text-white"
                    : ICON[tingkat] ?? "bg-stone-100 text-stone-700"
              }`}
            >
              {murni && verdictOk ? (
                <ShieldCheck className="cek-check-pop h-8 w-8" aria-hidden />
              ) : convert && verdictOk ? (
                <AlertTriangle className="cek-check-pop h-8 w-8" aria-hidden />
              ) : manipulasi || berubah ? (
                <AlertTriangle className="cek-check-pop h-8 w-8" aria-hidden />
              ) : (
                <X className="cek-check-pop h-7 w-7" aria-hidden />
              )}
            </div>
          </div>

          {!hasil.found ? (
            <p className="text-center font-semibold text-rose-700">
              {hasil.pesan ?? "Dokumen tidak dikenali."}
            </p>
          ) : (
            <>
              <p
                className={`text-center text-lg font-bold ${
                  manipulasi || berubah
                    ? TONE.teks_berubah
                    : TONE[tingkat] ?? "text-stone-800"
                }`}
              >
                {hasil.integritas.label}
              </p>
              <p
                className={`text-center text-sm ${
                  murni
                    ? "text-emerald-800/80"
                    : convert
                      ? "text-amber-900/80"
                      : berubah
                        ? "text-rose-800/80"
                        : "text-stone-600"
                }`}
              >
                {hasil.integritas.deskripsi}
              </p>

              <div className="rounded-xl bg-white px-4 py-3 text-center ring-1 ring-stone-200">
                <p className="font-medium text-stone-900">{hasil.perihal}</p>
                <p className="text-sm text-stone-500">{hasil.nomor}</p>
              </div>

              <ul className="space-y-2 text-sm">
                <ResultRow
                  ok={Boolean(hasil.qrAsli)}
                  warn={!hasil.qrAsli}
                  delay="40ms"
                  label="QR resmi"
                />
                <ResultRow
                  ok={hasil.integritas.teksCocok === true}
                  danger={hasil.integritas.teksCocok === false}
                  warn={hasil.integritas.teksCocok === null}
                  delay="80ms"
                  label={
                    hasil.integritas.teksCocok === true
                      ? "Isi teks sesuai"
                      : hasil.integritas.teksCocok === false
                        ? "Isi teks berubah"
                        : "Isi teks belum terbaca"
                  }
                />
                <ResultRow
                  ok={Boolean(hasil.parafOk)}
                  warn={!hasil.parafOk}
                  delay="120ms"
                  label={hasil.parafOleh ? `Paraf WD — ${hasil.parafOleh}` : "Paraf Wakil Dekan"}
                />
                <ResultRow
                  ok={Boolean(hasil.signatureOk)}
                  warn={!hasil.signatureOk}
                  delay="160ms"
                  label={
                    hasil.penanda
                      ? `TTD Dekan — ${hasil.penanda}${
                          hasil.waktu ? ` · ${new Date(hasil.waktu).toLocaleString("id-ID")}` : ""
                        }`
                      : "Tanda tangan Dekan"
                  }
                />
              </ul>

              {hasil.token ? (
                <Link
                  href={`/verifikasi/${hasil.token}`}
                  className="inline-flex w-full items-center justify-center rounded-xl bg-[#0b3d4a] px-4 py-2.5 text-sm font-semibold text-white"
                >
                  {manipulasi ? "Lihat dokumen asli" : "Unduh dokumen asli"}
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
            Periksa berkas lain
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function ResultRow({
  ok,
  warn,
  danger,
  delay,
  label,
}: {
  ok: boolean;
  warn?: boolean;
  danger?: boolean;
  delay: string;
  label: string;
}) {
  const tone = ok
    ? "bg-emerald-50 text-emerald-900"
    : danger
      ? "bg-rose-100 text-rose-900"
      : warn
        ? "bg-amber-50 text-amber-900"
        : "bg-stone-50 text-stone-700";
  return (
    <li
      className={`cek-check-pop flex items-start gap-2 rounded-xl px-3 py-2 ${tone}`}
      style={{ animationDelay: delay }}
    >
      {ok ? <Check className="mt-0.5 h-4 w-4 shrink-0" /> : <X className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{label}</span>
    </li>
  );
}
