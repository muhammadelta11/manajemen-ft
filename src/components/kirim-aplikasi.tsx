"use client";

import { useEffect, useState, useTransition } from "react";
import { kirimSuratAplikasiAction } from "@/app/actions/kirim-publik";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { KEPERLUAN_SURAT, PEMOHON_JENIS, type PemohonJenis } from "@/lib/kirim-meta";
import { BotGateField } from "@/components/simple-captcha-field";

export function KirimAplikasi() {
  const [installed, setInstalled] = useState(false);
  const [ready, setReady] = useState(false);
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kode, setKode] = useState<string | null>(null);
  const [tersalin, setTersalin] = useState(false);
  const [jenis, setJenis] = useState<PemohonJenis | "">("");
  const [pending, start] = useTransition();

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      ("standalone" in navigator && Boolean((navigator as { standalone?: boolean }).standalone));
    const local = location.hostname === "localhost" || location.hostname === "127.0.0.1";
    setInstalled(standalone || local);
    setReady(true);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  function onSubmit(formData: FormData) {
    setError(null);
    start(async () => {
      try {
        const result = await kirimSuratAplikasiAction(formData);
        setTersalin(false);
        setKode(result.kode);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal mengirim.");
      }
    });
  }

  if (!ready) return null;

  async function salinKode() {
    if (!kode) return;
    try {
      await navigator.clipboard.writeText(kode);
    } catch {
      const area = document.createElement("textarea");
      area.value = kode;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setTersalin(true);
  }

  if (kode) {
    return (
      <div className="rounded-2xl bg-white p-6 text-center">
        <p className="text-sm text-stone-500">Surat terkirim. Salin kode ini sebelum menutup halaman.</p>
        <p className="mt-3 font-mono text-xl font-bold tracking-wide">{kode}</p>
        <button
          type="button"
          onClick={() => void salinKode()}
          className="mt-4 h-11 w-full rounded-xl bg-[#0b3d4a] text-sm font-semibold text-white"
        >
          {tersalin ? "Kode tersalin" : "Salin kode pelacakan"}
        </button>
        <p className="mt-3 text-xs text-stone-500">Tempel di catatan atau chat WhatsApp Anda. Kode ini yang dipakai di halaman Lacak.</p>
        <a href={`/lacak?kode=${kode}`} className="mt-3 inline-block text-sm font-semibold text-teal-800 underline">
          Lacak status
        </a>
      </div>
    );
  }

  if (!installed) {
    return (
      <div className="rounded-2xl bg-white p-6">
        <h2 className="text-xl font-bold">Pasang aplikasinya dulu</h2>
        <p className="mt-2 text-sm text-stone-600">
          Mengirim surat ke Tata Usaha hanya bisa dari aplikasi Android Manajemen FT, bukan dari
          browser biasa. Di Chrome: menu ⋮ lalu <b>Pasang aplikasi</b> atau <b>Tambahkan ke layar utama</b>.
        </p>
        {prompt ? (
          <button
            type="button"
            className="mt-4 h-11 rounded-xl bg-[#0b3d4a] px-4 text-sm font-semibold text-white"
            onClick={() => void prompt.prompt()}
          >
            Pasang aplikasi
          </button>
        ) : (
          <p className="mt-4 text-sm text-stone-500">
            Buka halaman ini di Chrome Android, lalu pasang aplikasinya.
          </p>
        )}
      </div>
    );
  }

  return (
    <form action={onSubmit} className="space-y-3 rounded-2xl bg-white p-6">
      <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-950">
        <p className="font-semibold">Agar surat terkirim</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[13px] leading-snug">
          <li>Pilih asal pengirim: mahasiswa, dosen/tendik, atau orang luar.</li>
          <li>Isi identitas kampus atau nama instansi sesuai pilihan.</li>
          <li>Isi ditujukan ke siapa, jenis keperluan, lalu perihal yang jelas.</li>
          <li>Lampiran hanya PDF, JPG, atau PNG, maksimal 8 MB.</li>
        </ul>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="jenis">Asal pengirim</Label>
        <select
          id="jenis"
          name="jenis"
          required
          value={jenis}
          onChange={(e) => setJenis(e.target.value as PemohonJenis | "")}
          className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
        >
          <option value="">Pilih…</option>
          {PEMOHON_JENIS.map((row) => (
            <option key={row.id} value={row.id}>
              {row.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="nama">Nama pengirim</Label>
        <Input id="nama" name="nama" required autoComplete="name" placeholder="Nama lengkap" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="kontak">WhatsApp / email</Label>
        <Input id="kontak" name="kontak" required autoComplete="tel" placeholder="08… atau nama@email.com" />
      </div>

      {jenis === "mahasiswa" ? (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="identitas">NIM</Label>
            <Input id="identitas" name="identitas" required placeholder="Nomor Induk Mahasiswa" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prodi">Prodi</Label>
            <Input id="prodi" name="prodi" required placeholder="Contoh: Informatika" />
          </div>
        </>
      ) : null}

      {jenis === "dosen" ? (
        <div className="space-y-1.5">
          <Label htmlFor="identitas">NIP / NIDN</Label>
          <Input id="identitas" name="identitas" required placeholder="NIP atau NIDN" />
        </div>
      ) : null}

      {jenis === "eksternal" ? (
        <div className="space-y-1.5">
          <Label htmlFor="asal">Instansi</Label>
          <Input id="asal" name="asal" required placeholder="Nama instansi / lembaga" />
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="ditujukanKe">Ditujukan ke</Label>
        <Input
          id="ditujukanKe"
          name="ditujukanKe"
          required
          placeholder="Contoh: Dekan FT, Kaprodi Informatika, Kepala BAAK"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="keperluan">Jenis keperluan</Label>
        <select
          id="keperluan"
          name="keperluan"
          required
          className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
          defaultValue=""
        >
          <option value="">Pilih…</option>
          {KEPERLUAN_SURAT.map((row) => (
            <option key={row.id} value={row.id}>
              {row.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="perihal">Perihal</Label>
        <Textarea id="perihal" name="perihal" required placeholder="Contoh: Permohonan surat keterangan" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="file">Softfile PDF, JPG, atau PNG (maks. 8 MB)</Label>
        <Input
          id="file"
          name="file"
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          required
        />
      </div>
      <BotGateField action="kirim" />
      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          Surat belum terkirim. {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="h-11 w-full rounded-xl bg-[#0b3d4a] text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? "Mengirim…" : "Kirim ke Tata Usaha"}
      </button>
    </form>
  );
}

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void> };
