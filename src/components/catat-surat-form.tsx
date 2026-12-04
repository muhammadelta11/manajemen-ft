"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createSuratAction } from "@/app/actions/surat";
import { BerkasSuratFields } from "@/components/berkas-surat-fields";
import { SubmitButton } from "@/components/submit-button";
import { Label } from "@/components/ui/label";
import { ARAH_ARSIP } from "@/lib/arsip-rak";

export type TemplatPilihan = {
  id: string;
  nama: string;
  jenis_surat: "masuk" | "keluar";
  kategori_surat_id: string | null;
  perihal_default: string | null;
  konten: string | null;
  file_name: string | null;
};

export function CatatSuratForm({
  kategori,
  templat,
}: {
  kategori: { id: string; nama: string }[];
  templat: TemplatPilihan[];
}) {
  const router = useRouter();
  const [jenis, setJenis] = useState<"masuk" | "keluar">("keluar");
  const [kategoriId, setKategoriId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [arah, setArah] = useState("tu");
  const [apply, setApply] = useState<{
    perihal: string;
    ringkasan: string;
    asalTujuan?: string;
    stamp: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dipilih = templat.find((t) => t.id === templateId) ?? null;

  function pilihTemplat(id: string) {
    setTemplateId(id);
    const row = templat.find((t) => t.id === id);
    if (!row) return;
    setJenis(row.jenis_surat);
    setKategoriId(row.kategori_surat_id ?? "");
    setArah(row.jenis_surat === "masuk" ? "dekan" : "tu");
    setApply({
      perihal: row.perihal_default ?? "",
      ringkasan: row.konten ?? "",
      stamp: Date.now(),
    });
  }

  async function action(formData: FormData) {
    setError(null);
    try {
      const id = await createSuratAction(formData);
      router.push(`/surat/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Surat gagal disimpan.");
    }
  }

  return (
    <form action={action} className="space-y-4 rounded-xl border border-stone-200 bg-white/80 p-5">
      <div className="space-y-1.5">
        <Label htmlFor="templateId">Pakai templat</Label>
        <select
          id="templateId"
          value={templateId}
          onChange={(e) => pilihTemplat(e.target.value)}
          className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
        >
          <option value="">Tanpa templat</option>
          {templat.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nama}
              {t.jenis_surat === "keluar" ? " · keluar" : " · masuk"}
            </option>
          ))}
        </select>
        {dipilih?.file_name ? (
          <a
            href={`/api/template/${dipilih.id}/file`}
            className="inline-block text-sm font-semibold text-[var(--brand-deep)] underline"
          >
            Unduh berkas templat ({dipilih.file_name})
          </a>
        ) : (
          <p className="text-xs text-stone-500">
            Templat mengisi jenis, kategori, perihal, dan isi. Berkas Word/PDF yang dipasang bisa diunduh lalu
            diunggah kembali setelah dilengkapi.
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="jenisSurat">Jenis</Label>
          <select
            id="jenisSurat"
            name="jenisSurat"
            value={jenis}
            onChange={(e) => {
              const next = e.target.value as "masuk" | "keluar";
              setJenis(next);
              setArah(next === "masuk" ? "dekan" : "tu");
            }}
            className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
          >
            <option value="masuk">Masuk</option>
            <option value="keluar">Keluar</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="kategoriSuratId">Kategori</Label>
          <select
            id="kategoriSuratId"
            name="kategoriSuratId"
            value={kategoriId}
            onChange={(e) => setKategoriId(e.target.value)}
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

      <input type="hidden" name="templateId" value={templateId} />
      <div className="space-y-1.5">
        <Label htmlFor="arahArsip">Rak arsip</Label>
        <select
          id="arahArsip"
          name="arahArsip"
          value={arah}
          onChange={(e) => setArah(e.target.value)}
          className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
        >
          {ARAH_ARSIP.map((row) => (
            <option key={row.id} value={row.id}>
              {row.label}
              {row.id === "kaprodi" ? " — wadah saja" : ""}
            </option>
          ))}
        </select>
      </div>

      <BerkasSuratFields apply={apply} />
      <p className="rounded-lg bg-stone-50 p-3 text-xs text-stone-600">
        Surat <b>masuk</b> otomatis diteruskan ke Dekan untuk disposisi. Surat <b>keluar</b> dibuat sebagai draf
        untuk diajukan ke Wakil Dekan. Kode pelacakan dibuat otomatis.
      </p>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <SubmitButton pendingLabel="Menyimpan…">Simpan & buat kode pelacakan</SubmitButton>
    </form>
  );
}
