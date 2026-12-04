"use client";

import { useState } from "react";
import { createTemplateAction, deleteTemplateAction, toggleTemplateAction } from "@/app/actions/template";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type TemplateCard = {
  id: string;
  nama: string;
  kode: string | null;
  jenis_surat: "masuk" | "keluar";
  kategori_nama: string | null;
  perihal_default: string | null;
  file_name: string | null;
  is_active: boolean;
};

export function TemplateManager({
  rows,
  kategori,
  dbError,
}: {
  rows: TemplateCard[];
  kategori: { id: string; nama: string }[];
  dbError?: string | null;
}) {
  const [error, setError] = useState<string | null>(null);

  async function simpan(formData: FormData) {
    setError(null);
    try {
      await createTemplateAction(formData);
      (document.getElementById("form-templat") as HTMLFormElement | null)?.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Templat gagal disimpan.");
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="space-y-3">
        {dbError ? <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">{dbError}</p> : null}
        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            Belum ada templat. Pasang jenis surat yang biasa dipakai TU, misalnya surat tugas, keterangan, atau undangan.
          </p>
        ) : (
          rows.map((row) => (
            <article key={row.id} className="rounded-xl border border-stone-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold">{row.nama}</h2>
                  <p className="text-sm text-stone-600">
                    {row.jenis_surat === "keluar" ? "Surat keluar" : "Surat masuk"}
                    {row.kategori_nama ? ` · ${row.kategori_nama}` : ""}
                    {row.kode ? ` · ${row.kode}` : ""}
                    {row.is_active ? "" : " · nonaktif"}
                  </p>
                  {row.perihal_default ? (
                    <p className="mt-1 text-sm text-stone-700">{row.perihal_default}</p>
                  ) : null}
                  {row.file_name ? (
                    <a
                      href={`/api/template/${row.id}/file`}
                      className="mt-1 inline-block text-sm font-semibold text-[var(--brand-deep)] underline"
                    >
                      {row.file_name}
                    </a>
                  ) : (
                    <p className="mt-1 text-xs text-stone-500">Isi teks saja, tanpa berkas.</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <form action={toggleTemplateAction}>
                    <input type="hidden" name="id" value={row.id} />
                    <input type="hidden" name="isActive" value={row.is_active ? "false" : "true"} />
                    <button type="submit" className="h-9 rounded-lg border border-stone-300 px-3 text-sm">
                      {row.is_active ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  </form>
                  <form action={deleteTemplateAction}>
                    <input type="hidden" name="id" value={row.id} />
                    <button
                      type="submit"
                      className="h-9 rounded-lg px-3 text-sm text-red-700"
                      onClick={(e) => {
                        if (!confirm(`Hapus templat “${row.nama}”?`)) e.preventDefault();
                      }}
                    >
                      Hapus
                    </button>
                  </form>
                </div>
              </div>
            </article>
          ))
        )}
      </section>

      <form id="form-templat" action={simpan} className="h-fit space-y-3 rounded-xl border border-stone-200 bg-white p-4">
        <h2 className="text-lg font-semibold">Pasang templat</h2>
        <div className="space-y-1.5">
          <Label htmlFor="nama">Nama jenis surat</Label>
          <Input id="nama" name="nama" required placeholder="Surat tugas" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="kode">Kode singkat</Label>
          <Input id="kode" name="kode" placeholder="ST" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="jenisSurat">Jenis</Label>
            <select
              id="jenisSurat"
              name="jenisSurat"
              defaultValue="keluar"
              className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="keluar">Keluar</option>
              <option value="masuk">Masuk</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="kategoriSuratId">Kategori</Label>
            <select
              id="kategoriSuratId"
              name="kategoriSuratId"
              className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="">—</option>
              {kategori.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="perihalDefault">Perihal bawaan</Label>
          <Input id="perihalDefault" name="perihalDefault" placeholder="Permohonan surat tugas" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="konten">Isi / catatan bawaan</Label>
          <Textarea id="konten" name="konten" placeholder="Kalimat pembuka yang selalu dipakai pada jenis ini." />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="file">Berkas contoh (PDF/DOC/DOCX, maks 5 MB)</Label>
          <Input id="file" name="file" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
        </div>
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        <SubmitButton pendingLabel="Menyimpan templat…">Simpan templat</SubmitButton>
      </form>
    </div>
  );
}
