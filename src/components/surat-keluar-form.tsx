"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSuratAction, cekNomorDuplikatAction } from "@/app/actions/surat";
import { bacaSuratAction } from "@/app/actions/baca-surat";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type KeluarBalasanCtx = {
  id: string;
  perihalMasuk: string;
  nomorMasuk: string;
  instruksiWd: string | null;
};

export function SuratKeluarForm({
  balasan = null,
  kategoriId = null,
}: {
  balasan?: KeluarBalasanCtx | null;
  kategoriId?: string | null;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [duplikat, setDuplikat] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [hasFile, setHasFile] = useState(false);
  const [meta, setMeta] = useState({
    nomorSurat: "",
    tanggalSurat: "",
    tujuan: "",
    perihal: "",
    ringkasan: balasan?.instruksiWd
      ? `Mengikuti instruksi WD:\n${balasan.instruksiWd}`
      : "",
    hint: "Unggah PDF surat yang sudah dibuat di Word. Nomor, tanggal, perihal, dan tujuan diisi otomatis.",
  });

  async function onFile(file: File | undefined) {
    setHasFile(Boolean(file && file.size > 0));
    setDuplikat(null);
    if (!file) return;
    setReading(true);
    setError(null);
    try {
      const data = new FormData();
      data.set("berkas", file);
      const draft = await bacaSuratAction(data);
      const next = {
        nomorSurat: draft.nomorSurat || "",
        tanggalSurat: draft.tanggalSurat || new Date().toISOString().slice(0, 10),
        tujuan: draft.asalTujuan || "",
        perihal: draft.perihal || (balasan ? `Balasan: ${balasan.perihalMasuk}` : ""),
        ringkasan: draft.ringkasan || meta.ringkasan,
        hint: draft.catatan || "Data terbaca dari PDF. Periksa sebelum menyimpan.",
      };
      setMeta(next);
      if (next.nomorSurat) {
        const cek = await cekNomorDuplikatAction(next.nomorSurat, "keluar", next.tanggalSurat);
        setDuplikat(cek.duplikat ? cek.pesan : null);
      }
    } finally {
      setReading(false);
    }
  }

  async function onNomorBlur() {
    if (!meta.nomorSurat.trim()) {
      setDuplikat(null);
      return;
    }
    const cek = await cekNomorDuplikatAction(meta.nomorSurat, "keluar", meta.tanggalSurat);
    setDuplikat(cek.duplikat ? cek.pesan : null);
  }

  async function action(formData: FormData) {
    setError(null);
    if (!hasFile) {
      setError("Berkas PDF wajib diunggah. Buat surat di Word, simpan PDF, lalu unggah.");
      return;
    }
    if (duplikat) {
      setError(duplikat);
      return;
    }
    try {
      const id = await createSuratAction(formData);
      router.push(`/surat/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Surat keluar gagal disimpan.");
    }
  }

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="jenisSurat" value="keluar" />
      <input type="hidden" name="arahArsip" value="tu" />
      <input type="hidden" name="kanal" value="softfile" />
      <input type="hidden" name="tanggalTerimaKirim" value={meta.tanggalSurat} />
      {kategoriId ? <input type="hidden" name="kategoriSuratId" value={kategoriId} /> : null}
      {balasan ? <input type="hidden" name="balasanDariId" value={balasan.id} /> : null}

      {balasan ? (
        <section className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
            Balasan atas surat masuk
          </p>
          <Link href={`/surat/${balasan.id}`} className="mt-1 block font-semibold text-[var(--brand-deep)] underline">
            {balasan.nomorMasuk}
          </Link>
          <p className="mt-1 text-sm text-stone-600">{balasan.perihalMasuk}</p>
          {balasan.instruksiWd ? (
            <blockquote className="mt-3 rounded-xl border border-teal-200 bg-teal-50/80 p-3 text-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-teal-800">Instruksi WD</p>
              <p className="mt-1 whitespace-pre-wrap text-stone-800">{balasan.instruksiWd}</p>
            </blockquote>
          ) : null}
        </section>
      ) : (
        <section className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm">
          <p className="text-sm text-stone-600">
            Surat keluar mandiri — dari perintah langsung, disposisi, atau kebutuhan TU. Tidak wajib
            terkait surat masuk.
          </p>
          <ol className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
            <li className="rounded-full bg-[var(--brand-deep)] px-2.5 py-1 text-white">1 Upload PDF</li>
            <li className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-500">2 Paraf WD</li>
            <li className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-500">3 TTD Dekan</li>
            <li className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-500">4 Kirim</li>
          </ol>
        </section>
      )}

      <section className="space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm">
        <div>
          <h2 className="font-display text-xl">1. Unggah PDF surat</h2>
          <p className="text-sm text-stone-600">
            Buat di Word → PDF, lalu unggah. Sistem membaca nomor, tanggal, perihal, dan tujuan.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="file">Berkas PDF (wajib)</Label>
          <Input
            id="file"
            name="file"
            type="file"
            required
            accept=".pdf,application/pdf"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          <p className={`text-xs ${reading ? "text-teal-800" : "text-stone-500"}`}>
            {reading ? "Membaca PDF…" : meta.hint}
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
              onChange={(e) => {
                setMeta({ ...meta, nomorSurat: e.target.value });
                setDuplikat(null);
              }}
              onBlur={() => void onNomorBlur()}
              placeholder="Terisi dari PDF"
            />
            {duplikat ? <p className="text-xs text-rose-700">{duplikat}</p> : null}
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

        <div className="space-y-1.5">
          <Label htmlFor="perihal">Perihal</Label>
          <Input
            id="perihal"
            name="perihal"
            required
            value={meta.perihal}
            onChange={(e) => setMeta({ ...meta, perihal: e.target.value })}
            placeholder="Terisi dari PDF"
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
            placeholder="Terisi dari PDF"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ringkasan">Catatan internal (opsional)</Label>
          <Textarea
            id="ringkasan"
            name="ringkasan"
            rows={3}
            value={meta.ringkasan}
            onChange={(e) => setMeta({ ...meta, ringkasan: e.target.value })}
          />
        </div>
      </section>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Menyimpan…" disabled={Boolean(duplikat)}>
          Simpan draf surat keluar
        </SubmitButton>
        <Link
          href={balasan ? `/surat/${balasan.id}` : "/surat?kotak=keluar"}
          className="text-sm font-semibold text-stone-600 underline"
        >
          Batal
        </Link>
      </div>
    </form>
  );
}
