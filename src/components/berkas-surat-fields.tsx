"use client";

import { useEffect, useState } from "react";
import { bacaSuratAction } from "@/app/actions/baca-surat";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type ApplyDraft = {
  perihal?: string;
  ringkasan?: string;
  asalTujuan?: string;
  stamp: number;
};

/** Berkas ditaruh di atas. Nomor, tanggal, asal, dan perihal terisi dari isi berkas. */
export function BerkasSuratFields({
  apply,
  initial,
}: {
  apply?: ApplyDraft | null;
  initial?: Partial<{
    nomorSurat: string;
    tanggalSurat: string;
    tanggalTerimaKirim: string;
    asalTujuan: string;
    perihal: string;
    ringkasan: string;
  }> | null;
}) {
  const [reading, setReading] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [meta, setMeta] = useState({
    nomorSurat: initial?.nomorSurat ?? "",
    tanggalSurat: initial?.tanggalSurat ?? "",
    tanggalTerimaKirim: initial?.tanggalTerimaKirim ?? "",
    asalTujuan: initial?.asalTujuan ?? "",
    perihal: initial?.perihal ?? "",
    ringkasan: initial?.ringkasan ?? "",
  });

  useEffect(() => {
    if (!apply?.stamp) return;
    setMeta((curr) => ({
      ...curr,
      perihal: apply.perihal || curr.perihal,
      ringkasan: apply.ringkasan || curr.ringkasan,
      asalTujuan: apply.asalTujuan || curr.asalTujuan,
    }));
  }, [apply]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setReading(true);
    setHint(null);
    try {
      const data = new FormData();
      data.set("berkas", file);
      const draft = await bacaSuratAction(data);
      const today = new Date().toISOString().slice(0, 10);
      setMeta((curr) => ({
        nomorSurat: draft.nomorSurat || curr.nomorSurat,
        tanggalSurat: draft.tanggalSurat || curr.tanggalSurat,
        tanggalTerimaKirim: curr.tanggalTerimaKirim || draft.tanggalSurat || today,
        asalTujuan: draft.asalTujuan || curr.asalTujuan,
        perihal: draft.perihal || curr.perihal,
        ringkasan: draft.ringkasan || curr.ringkasan,
      }));
      setHint(draft.catatan);
    } finally {
      setReading(false);
    }
  }

  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="file">Berkas (PDF/JPG/PNG, maks 10 MB)</Label>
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
            : "Nomor, tanggal, asal, dan perihal diisi dari berkas. Anda bisa mengubahnya."}
        </p>
        {hint ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{hint}</p> : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="nomorSurat">Nomor surat</Label>
        <Input
          id="nomorSurat"
          name="nomorSurat"
          required
          value={meta.nomorSurat}
          onChange={(e) => setMeta({ ...meta, nomorSurat: e.target.value })}
          placeholder="Terisi otomatis bila terbaca"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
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
          <Label htmlFor="tanggalTerimaKirim">Tanggal terima/kirim</Label>
          <Input
            id="tanggalTerimaKirim"
            name="tanggalTerimaKirim"
            type="date"
            required
            value={meta.tanggalTerimaKirim}
            onChange={(e) => setMeta({ ...meta, tanggalTerimaKirim: e.target.value })}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="asalTujuan">Asal / tujuan</Label>
        <Input
          id="asalTujuan"
          name="asalTujuan"
          required
          value={meta.asalTujuan}
          onChange={(e) => setMeta({ ...meta, asalTujuan: e.target.value })}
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
        <Label htmlFor="ringkasan">Ringkasan</Label>
        <Textarea
          id="ringkasan"
          name="ringkasan"
          value={meta.ringkasan}
          onChange={(e) => setMeta({ ...meta, ringkasan: e.target.value })}
        />
      </div>
    </>
  );
}
