"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { createScanSuratAction } from "@/app/actions/surat";
import { bacaSuratAction } from "@/app/actions/baca-surat";
import { ResiKodePanel } from "@/components/resi-kode-panel";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ARAH_ARSIP } from "@/lib/arsip-rak";

type Shot = { id: string; url: string; file: File };

export function ScanSuratForm() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [resi, setResi] = useState<{ id: string; kode: string; perihal: string; nomor: string } | null>(
    null,
  );
  const [meta, setMeta] = useState({
    nomorSurat: "",
    tanggalSurat: "",
    asalTujuan: "",
    perihal: "",
    ringkasan: "",
  });
  const [pending, start] = useTransition();

  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const next: Shot[] = [];
    for (const file of Array.from(list)) {
      if (shots.length + next.length >= 6) break;
      const jpeg = await toJpeg(file);
      next.push({ id: crypto.randomUUID(), url: URL.createObjectURL(jpeg), file: jpeg });
    }
    const first = shots.length === 0 ? next[0]?.file : null;
    setShots((prev) => [...prev, ...next].slice(0, 6));
    if (first) void isiDariBerkas(first);
  }

  async function isiDariBerkas(file: File) {
    setReading(true);
    setHint(null);
    try {
      const data = new FormData();
      data.set("berkas", file);
      const draft = await bacaSuratAction(data);
      setMeta((curr) => ({
        nomorSurat: draft.nomorSurat || curr.nomorSurat,
        tanggalSurat: draft.tanggalSurat || curr.tanggalSurat,
        asalTujuan: draft.asalTujuan || curr.asalTujuan,
        perihal: draft.perihal || curr.perihal,
        ringkasan: draft.ringkasan || curr.ringkasan,
      }));
      setHint(draft.catatan);
    } finally {
      setReading(false);
    }
  }

  function remove(id: string) {
    setShots((prev) => {
      const hit = prev.find((s) => s.id === id);
      if (hit) URL.revokeObjectURL(hit.url);
      return prev.filter((s) => s.id !== id);
    });
  }

  function onSubmit(formData: FormData) {
    setError(null);
    if (shots.length === 0) {
      setError("Ambil foto surat terlebih dahulu.");
      return;
    }
    for (const shot of shots) formData.append("halaman", shot.file);
    start(async () => {
      try {
        const result = await createScanSuratAction(formData);
        setResi({
          id: result.id,
          kode: result.kode,
          perihal: meta.perihal,
          nomor: meta.nomorSurat,
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal menyimpan pindaian.");
      }
    });
  }

  if (resi) {
    return (
      <div className="space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Berhasil dipindai</p>
          <h2 className="font-display text-2xl">Serahkan kode ke pengantar</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Sama seperti pengirim lewat /kirim: pengantar hardfile juga dapat kode untuk melacak di /lacak.
          </p>
        </div>
        <ResiKodePanel kode={resi.kode} nomorSurat={resi.nomor} perihal={resi.perihal} />
        <div className="flex flex-wrap gap-2 print:hidden">
          <Link
            href={`/surat/${resi.id}`}
            className="inline-flex h-11 items-center rounded-xl bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white"
          >
            Lanjut sortir surat
          </Link>
          <Link
            href="/surat/scan"
            className="inline-flex h-11 items-center rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-semibold"
          >
            Scan surat berikutnya
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form action={onSubmit} className="space-y-5">
      <section className="panel p-5">
        <h2 className="text-lg font-semibold">1. Foto surat kertas</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Letakkan surat di tempat terang. Satu foto per halaman, maksimal 6 halaman. Setelah simpan, sistem
          menerbitkan kode pelacakan untuk diserahkan ke pengantar.
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          className="hidden"
          onChange={(e) => {
            void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="mt-4 h-12 rounded-xl bg-[var(--brand-deep)] px-5 text-sm font-semibold text-white"
        >
          Buka kamera / pilih foto
        </button>
        {shots.length > 0 ? (
          <ul className="mt-4 grid grid-cols-3 gap-2">
            {shots.map((s, i) => (
              <li key={s.id} className="relative">
                {/* pratinjau lokal, bukan gambar remote */}
                <img src={s.url} alt={`Halaman ${i + 1}`} className="h-28 w-full rounded-lg object-cover" />
                <button
                  type="button"
                  onClick={() => remove(s.id)}
                  className="absolute right-1 top-1 rounded bg-black/70 px-1.5 text-xs text-white"
                >
                  hapus
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="panel space-y-3 p-5">
        <h2 className="text-lg font-semibold">2. Data surat</h2>
        <p className="text-sm text-[var(--muted)]">
          {reading ? "Membaca berkas…" : "Diisi otomatis dari foto. Periksa sebelum menyimpan."}
        </p>
        {hint ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{hint}</p> : null}
        <div className="space-y-1.5">
          <Label htmlFor="arahArsip">Usulan tujuan</Label>
          <select
            id="arahArsip"
            name="arahArsip"
            defaultValue="dekan"
            className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
          >
            {ARAH_ARSIP.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label}
                {row.id === "kaprodi" ? " — wadah saja" : ""}
              </option>
            ))}
          </select>
          <p className="text-xs text-stone-500">
            Bisa diubah saat sortir. Surat belum dikirim ke pejabat sampai sortir disahkan.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="nomorSurat">Nomor surat</Label>
          <Input
            id="nomorSurat"
            name="nomorSurat"
            required
            value={meta.nomorSurat}
            onChange={(e) => setMeta({ ...meta, nomorSurat: e.target.value })}
            placeholder="Sesuai yang tercetak"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tanggalSurat">Tanggal surat</Label>
          <Input
            id="tanggalSurat"
            name="tanggalSurat"
            type="date"
            required
            value={meta.tanggalSurat}
            onChange={(e) => setMeta({ ...meta, tanggalSurat: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="asalTujuan">Dari siapa</Label>
          <Input
            id="asalTujuan"
            name="asalTujuan"
            required
            value={meta.asalTujuan}
            onChange={(e) => setMeta({ ...meta, asalTujuan: e.target.value })}
            placeholder="Nama pengirim / instansi"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="perihal">Perihal</Label>
          <Input
            id="perihal"
            name="perihal"
            required
            value={meta.perihal}
            onChange={(e) => setMeta({ ...meta, perihal: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ringkasan">Catatan TU (opsional)</Label>
          <Textarea
            id="ringkasan"
            name="ringkasan"
            value={meta.ringkasan}
            onChange={(e) => setMeta({ ...meta, ringkasan: e.target.value })}
          />
        </div>
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        <SubmitButton disabled={pending} pendingLabel="Menyimpan pindaian…">
          Simpan PDF & terbitkan kode
        </SubmitButton>
      </section>
    </form>
  );
}

async function toJpeg(file: File) {
  const bitmap = await createImageBitmap(file);
  const maxW = 1600;
  const scale = Math.min(1, maxW / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72));
  if (!blob) return file;
  return new File([blob], `halaman-${Date.now()}.jpg`, { type: "image/jpeg" });
}
