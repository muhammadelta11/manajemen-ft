"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSuratAction } from "@/app/actions/surat";
import { bacaSuratAction } from "@/app/actions/baca-surat";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type BalasanContext = {
  id: string;
  perihal: string;
  nomorSurat: string;
  tujuan: string;
  kategoriId: string | null;
  instruksiWd: string | null;
  nomorUsulan: string;
  tanggalHariIni: string;
};

export function BalasanSuratForm({ ctx }: { ctx: BalasanContext }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [meta, setMeta] = useState({
    nomorSurat: ctx.nomorUsulan,
    tanggalSurat: ctx.tanggalHariIni,
    tujuan: ctx.tujuan,
    perihal: `Balasan: ${ctx.perihal}`,
    ringkasan: ctx.instruksiWd
      ? `Mengikuti instruksi WD:\n${ctx.instruksiWd}`
      : `Balasan atas surat masuk ${ctx.nomorSurat}.`,
  });

  async function onFile(file: File | undefined) {
    if (!file) return;
    setReading(true);
    try {
      const data = new FormData();
      data.set("berkas", file);
      const draft = await bacaSuratAction(data);
      setMeta((curr) => ({
        nomorSurat: draft.nomorSurat || curr.nomorSurat,
        tanggalSurat: draft.tanggalSurat || curr.tanggalSurat,
        tujuan: draft.asalTujuan || curr.tujuan,
        perihal: draft.perihal || curr.perihal,
        ringkasan: draft.ringkasan || curr.ringkasan,
      }));
    } finally {
      setReading(false);
    }
  }

  async function action(formData: FormData) {
    setError(null);
    try {
      const id = await createSuratAction(formData);
      router.push(`/surat/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Draf balasan gagal disimpan.");
    }
  }

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="jenisSurat" value="keluar" />
      <input type="hidden" name="balasanDariId" value={ctx.id} />
      <input type="hidden" name="arahArsip" value="tu" />
      <input type="hidden" name="kanal" value="softfile" />
      {ctx.kategoriId ? <input type="hidden" name="kategoriSuratId" value={ctx.kategoriId} /> : null}
      <input type="hidden" name="tanggalTerimaKirim" value={meta.tanggalSurat} />

      <section className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
              Membalas surat masuk
            </p>
            <Link href={`/surat/${ctx.id}`} className="mt-1 block font-semibold text-[var(--brand-deep)] underline">
              {ctx.nomorSurat}
            </Link>
            <p className="mt-1 text-sm text-stone-600">{ctx.perihal}</p>
          </div>
          <ol className="flex flex-wrap gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
            <li className="rounded-full bg-[var(--brand-deep)] px-2.5 py-1 text-white">1 Draf</li>
            <li className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-500">2 Paraf WD</li>
            <li className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-500">3 TTD Dekan</li>
            <li className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-500">4 Kirim</li>
          </ol>
        </div>

        {ctx.instruksiWd ? (
          <blockquote className="mt-4 rounded-xl border border-teal-200 bg-teal-50/80 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-teal-800">Instruksi WD</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-stone-800">{ctx.instruksiWd}</p>
          </blockquote>
        ) : null}
      </section>

      <section className="space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm">
        <div>
          <h2 className="font-display text-xl">Isi draf balasan</h2>
          <p className="text-sm text-stone-600">Cukup lengkapi inti surat. Detail lain sudah diisi otomatis.</p>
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
          <Label htmlFor="asalTujuan">Ditujukan kepada</Label>
          <Input
            id="asalTujuan"
            name="asalTujuan"
            required
            value={meta.tujuan}
            onChange={(e) => setMeta({ ...meta, tujuan: e.target.value })}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ringkasan">Isi / ringkasan balasan</Label>
          <Textarea
            id="ringkasan"
            name="ringkasan"
            rows={5}
            value={meta.ringkasan}
            onChange={(e) => setMeta({ ...meta, ringkasan: e.target.value })}
            placeholder="Tuliskan isi balasan atau poin yang akan dikirim…"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="file">Berkas draf (opsional)</Label>
          <Input
            id="file"
            name="file"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/*"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          <p className="text-xs text-stone-500">
            {reading
              ? "Membaca berkas…"
              : "Unggah PDF/JPG bila sudah ada konsep. Boleh dikosongkan dulu."}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="nomorSurat">Nomor surat keluar</Label>
            <Input
              id="nomorSurat"
              name="nomorSurat"
              required
              value={meta.nomorSurat}
              onChange={(e) => setMeta({ ...meta, nomorSurat: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tanggalSurat">Tanggal</Label>
            <Input
              id="tanggalSurat"
              name="tanggalSurat"
              type="date"
              required
              value={meta.tanggalSurat}
              onChange={(e) => setMeta({ ...meta, tanggalSurat: e.target.value })}
            />
          </div>
        </div>
      </section>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Menyimpan draf…">Simpan draf balasan</SubmitButton>
        <Link href={`/surat/${ctx.id}`} className="text-sm font-semibold text-stone-600 underline">
          Kembali ke surat masuk
        </Link>
      </div>
      <p className="text-xs text-stone-500">
        Setelah disimpan, ajukan ke WD untuk paraf dari halaman detail surat keluar.
      </p>
    </form>
  );
}
