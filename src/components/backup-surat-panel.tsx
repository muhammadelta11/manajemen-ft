"use client";

import { useMemo, useState, useTransition } from "react";
import {
  previewBackupBulananAction,
  purgeBerkasBulananAction,
} from "@/app/actions/backup-surat";
import { Button } from "@/components/ui/button";

type Preview = {
  label: string;
  from: string;
  to: string;
  total: number;
  denganBerkas: number;
  bisaDilepas: number;
  perkiraanMb: number;
};

function currentMonth() {
  const now = new Date();
  return { tahun: now.getFullYear(), bulan: now.getMonth() + 1 };
}

export function BackupSuratPanel() {
  const awal = useMemo(() => currentMonth(), []);
  const [tahun, setTahun] = useState(awal.tahun);
  const [bulan, setBulan] = useState(awal.bulan);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function muatPreview() {
    setError(null);
    setInfo(null);
    start(async () => {
      try {
        const data = await previewBackupBulananAction(tahun, bulan);
        setPreview(data);
      } catch (e) {
        setPreview(null);
        setError(e instanceof Error ? e.message : "Gagal memuat ringkasan.");
      }
    });
  }

  function unduhZip() {
    setError(null);
    setInfo(null);
    const href = `/api/arsip/backup?tahun=${tahun}&bulan=${bulan}`;
    window.location.href = href;
    setInfo("Unduhan dimulai. Simpan ZIP di drive fakultas / disk eksternal sebelum melepas berkas.");
  }

  function lepasBerkas() {
    setError(null);
    setInfo(null);
    if (!preview || preview.bisaDilepas === 0) {
      setError("Tidak ada berkas yang bisa dilepas untuk bulan ini.");
      return;
    }
    const ok = window.confirm(
      `Lepas ${preview.bisaDilepas} berkas dari storage untuk ${preview.label}?\n\nPastikan ZIP backup sudah diunduh dan disimpan aman. Metadata surat tetap ada di sistem.`,
    );
    if (!ok) return;

    start(async () => {
      try {
        const result = await purgeBerkasBulananAction(tahun, bulan);
        setInfo(`Berhasil melepas ${result.dilepas} berkas dari storage (${result.label}).`);
        const data = await previewBackupBulananAction(tahun, bulan);
        setPreview(data);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal melepas berkas.");
      }
    });
  }

  const bulanOptions = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];

  return (
    <div className="space-y-5">
      <section className="panel space-y-4 p-5">
        <div>
          <h2 className="font-display text-xl">Pilih bulan</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Backup berisi indeks Excel + semua PDF/foto bulan itu dalam satu ZIP.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm">
            <span className="font-semibold">Bulan</span>
            <select
              value={bulan}
              onChange={(e) => {
                setBulan(Number(e.target.value));
                setPreview(null);
              }}
              className="h-11 w-full rounded-xl border border-[var(--line)] bg-white px-3"
            >
              {bulanOptions.map((nama, i) => (
                <option key={nama} value={i + 1}>
                  {nama}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5 text-sm">
            <span className="font-semibold">Tahun</span>
            <input
              type="number"
              min={2020}
              max={2100}
              value={tahun}
              onChange={(e) => {
                setTahun(Number(e.target.value));
                setPreview(null);
              }}
              className="h-11 w-full rounded-xl border border-[var(--line)] bg-white px-3"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={muatPreview}
          disabled={pending}
          className="inline-flex h-11 items-center rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-semibold disabled:opacity-60"
        >
          {pending ? "Memuat…" : "Lihat ringkasan"}
        </button>
      </section>

      {preview ? (
        <section className="panel space-y-4 p-5">
          <div>
            <h2 className="font-display text-xl">Ringkasan {preview.label}</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Periode {preview.from} s/d {preview.to}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-[var(--mist)] p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Surat</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{preview.total}</p>
            </div>
            <div className="rounded-xl bg-[var(--mist)] p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Punya berkas</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{preview.denganBerkas}</p>
            </div>
            <div className="rounded-xl bg-[var(--mist)] p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Perkiraan ukuran</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{preview.perkiraanMb} MB</p>
            </div>
          </div>

          <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-700">
            <li>Unduh ZIP dan simpan di drive fakultas / disk eksternal.</li>
            <li>Buka ZIP, cek folder berkas/ dan indeks Excel.</li>
            <li>Kalau sudah aman, lepas berkas dari storage untuk menghemat kuota.</li>
          </ol>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={unduhZip}
              disabled={preview.total === 0 || pending}
              className="inline-flex h-11 items-center rounded-xl bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white disabled:opacity-60"
            >
              Unduh ZIP backup
            </button>
            <Button
              type="button"
              variant="secondary"
              disabled={preview.bisaDilepas === 0 || pending}
              onClick={lepasBerkas}
            >
              {pending ? "Melepas…" : `Lepas berkas dari storage (${preview.bisaDilepas})`}
            </Button>
          </div>
        </section>
      ) : null}

      {error ? <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-900">{error}</p> : null}
      {info ? <p className="rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-950">{info}</p> : null}
    </div>
  );
}
