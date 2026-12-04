"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { cekDokumenUploadAction, type HasilCekDokumen } from "@/app/actions/cek-dokumen";
import { SubmitButton } from "@/components/submit-button";

const TONE: Record<string, string> = {
  identik: "text-emerald-700",
  teks_sah: "text-teal-800",
  teks_berubah: "text-rose-700",
  tidak_terbaca: "text-amber-800",
  belum_ditandatangani: "text-amber-800",
};

export function CekUploadForm({ defaultKode = "", defaultToken = "" }: { defaultKode?: string; defaultToken?: string }) {
  const [pending, start] = useTransition();
  const [hasil, setHasil] = useState<HasilCekDokumen | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onSubmit(formData: FormData) {
    setError(null);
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

  return (
    <div className="space-y-4">
      <form action={onSubmit} className="space-y-3 rounded-2xl bg-white p-5 shadow-xl">
        <p className="text-sm text-stone-600">
          Khusus <b>surat keluar</b> yang diterbitkan fakultas. Unggah PDF bertanda untuk memastikan
          ada <b>paraf WD</b> dan <b>TTD Dekan</b>, serta isi tidak diubah.
        </p>
        <input
          name="kode"
          defaultValue={defaultKode}
          placeholder="Kode FT-K-… (opsional)"
          className="h-11 w-full rounded-xl border border-stone-200 px-3 text-sm uppercase outline-none"
        />
        <input
          name="token"
          defaultValue={defaultToken}
          placeholder="Token dari QR (opsional)"
          className="h-11 w-full rounded-xl border border-stone-200 px-3 text-sm outline-none"
        />
        <input
          name="berkas"
          type="file"
          accept=".pdf,application/pdf"
          required
          className="block w-full text-sm"
        />
        <SubmitButton pendingLabel="Memeriksa…" disabled={pending}>
          Cek keabsahan surat keluar
        </SubmitButton>
      </form>

      {error ? <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p> : null}

      {hasil ? (
        <div className="rounded-2xl bg-white p-6 shadow-xl">
          {!hasil.found ? (
            <p className="font-semibold text-rose-700">
              {hasil.pesan ?? "Surat keluar tidak ditemukan."}
            </p>
          ) : (
            <>
              <p className={`text-lg font-bold ${TONE[hasil.integritas.tingkat] ?? "text-stone-800"}`}>
                {hasil.integritas.label}
              </p>
              <p className="mt-1 text-sm text-stone-600">{hasil.integritas.deskripsi}</p>
              <p className="mt-3 font-medium">{hasil.perihal}</p>
              <p className="text-sm text-stone-500">
                {hasil.nomor}
                {hasil.kodeTracking ? ` · ${hasil.kodeTracking}` : ""}
              </p>

              <ul className="mt-4 space-y-2 rounded-xl bg-stone-50 p-3 text-sm">
                <li className={hasil.parafOk ? "text-emerald-800" : "text-amber-800"}>
                  {hasil.parafOk ? "✓" : "○"} Paraf Wakil Dekan
                  {hasil.parafOleh ? ` — ${hasil.parafOleh}` : ""}
                </li>
                <li className={hasil.signatureOk ? "text-emerald-800" : "text-amber-800"}>
                  {hasil.signatureOk ? "✓" : "○"} Tanda tangan Dekan
                  {hasil.penanda ? ` — ${hasil.penanda}` : ""}
                  {hasil.waktu ? ` · ${new Date(hasil.waktu).toLocaleString("id-ID")}` : ""}
                </li>
                <li className="text-xs text-stone-500">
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
                  className="mt-4 inline-block text-sm font-semibold text-teal-800 underline"
                >
                  Buka halaman verifikasi / unduh asli
                </Link>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
