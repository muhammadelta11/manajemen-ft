"use client";

import { useEffect, useState, useTransition } from "react";
import { kirimSuratAplikasiAction } from "@/app/actions/kirim-publik";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { KEPERLUAN_SURAT, PEMOHON_JENIS, type PemohonJenis } from "@/lib/kirim-meta";
import { BotGateField } from "@/components/simple-captcha-field";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isInstalledPwa() {
  if (typeof window === "undefined") return false;
  const modes = ["standalone", "fullscreen", "minimal-ui", "window-controls-overlay"] as const;
  if (modes.some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches)) return true;
  return (
    "standalone" in navigator &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

function platformHint(): "ios" | "android" | "desktop" {
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  if (/android/i.test(ua)) return "android";
  return "desktop";
}

export function KirimAplikasi() {
  const [installed, setInstalled] = useState(false);
  const [ready, setReady] = useState(false);
  const [hint, setHint] = useState<"ios" | "android" | "desktop">("desktop");
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [justInstalled, setJustInstalled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kode, setKode] = useState<string | null>(null);
  const [tersalin, setTersalin] = useState(false);
  const [jenis, setJenis] = useState<PemohonJenis | "">("");
  const [pending, start] = useTransition();

  useEffect(() => {
    const local = location.hostname === "localhost" || location.hostname === "127.0.0.1";
    setHint(platformHint());
    setInstalled(isInstalledPwa() || local);
    setReady(true);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);

    const media = window.matchMedia("(display-mode: standalone)");
    const onMode = () => {
      if (isInstalledPwa()) setInstalled(true);
    };
    media.addEventListener?.("change", onMode);

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      media.removeEventListener?.("change", onMode);
    };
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

  async function pasangAplikasi() {
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    setPrompt(null);
    if (choice.outcome === "accepted") {
      setJustInstalled(true);
      if (isInstalledPwa()) setInstalled(true);
    }
  }

  if (kode) {
    return (
      <div className="rounded-2xl bg-white p-6 text-center">
        <p className="text-sm font-semibold text-emerald-800">Surat diterima TU</p>
        <p className="mt-1 text-sm text-stone-600">
          Simpan kode di bawah. Tanpa kode, status sulit dilacak.
        </p>
        <p className="mt-3 font-mono text-xl font-bold tracking-wide">{kode}</p>
        <button
          type="button"
          onClick={() => void salinKode()}
          className="mt-4 h-11 w-full rounded-xl bg-[#0b3d4a] text-sm font-semibold text-white"
        >
          {tersalin ? "Kode tersalin" : "Salin kode pelacakan"}
        </button>
        <a
          href={`/lacak?kode=${kode}`}
          className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-xl border border-teal-700 text-sm font-semibold text-teal-900"
        >
          Lacak status sekarang
        </a>
        <ul className="mt-4 space-y-1.5 text-left text-xs leading-snug text-stone-600">
          <li>· TU akan sortir, lalu meneruskan ke pejabat bila perlu.</li>
          <li>· Tidak semua surat mendapat balasan tertulis — ikut disposisi pimpinan.</li>
          <li>· Jika ada surat keluar balasan, TU yang menyerahkan/mengirim file resmi.</li>
        </ul>
      </div>
    );
  }

  if (!installed) {
    const deskripsi =
      hint === "desktop"
        ? "Mengirim surat ke Tata Usaha hanya dari aplikasi yang terpasang (bukan tab browser biasa). Di Chrome atau Edge Windows/macOS: ikon pasang di bilah alamat, atau menu ⋮ → Pasang Manajemen FT / Pasang aplikasi."
        : hint === "ios"
          ? "Mengirim surat hanya dari aplikasi di layar utama. Di Safari: Bagikan → Tambah ke Layar Utama, lalu buka dari ikon itu."
          : "Mengirim surat ke Tata Usaha hanya dari aplikasi Android Manajemen FT, bukan dari browser biasa. Di Chrome: menu ⋮ lalu Pasang aplikasi atau Tambahkan ke layar utama.";

    const fallback =
      hint === "desktop"
        ? "Di Chrome/Edge desktop: klik ikon Pasang (⊕ / komputer) di kanan bilah alamat, atau menu ⋮ → Pasang aplikasi. Setelah terpasang, buka jendela aplikasi itu — bukan tab browser."
        : hint === "ios"
          ? "Buka halaman ini di Safari, lalu Bagikan → Tambah ke Layar Utama."
          : "Buka halaman ini di Chrome Android, lalu pasang aplikasinya.";

    return (
      <div className="rounded-2xl bg-white p-6">
        <h2 className="text-xl font-bold">Pasang aplikasinya dulu</h2>
        <p className="mt-2 text-sm text-stone-600">{deskripsi}</p>
        {justInstalled ? (
          <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            Aplikasi terpasang. Buka dari ikon desktop / Start / layar utama, lalu kirim surat dari
            jendela aplikasi itu.
          </p>
        ) : null}
        {prompt ? (
          <button
            type="button"
            className="mt-4 h-11 rounded-xl bg-[#0b3d4a] px-4 text-sm font-semibold text-white"
            onClick={() => void pasangAplikasi()}
          >
            Pasang aplikasi
          </button>
        ) : (
          <p className="mt-4 text-sm text-stone-500">{fallback}</p>
        )}
      </div>
    );
  }

  return (
    <form action={onSubmit} className="space-y-3 rounded-2xl bg-white p-6">
      <div className="rounded-xl border border-teal-200 bg-teal-50/80 px-3 py-3 text-sm text-teal-950">
        <p className="font-semibold">Yang perlu Anda ketahui</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[13px] leading-snug">
          <li>Ini pengiriman softfile ke TU — bukan chat dan bukan tanda tangan digital.</li>
          <li>
            Setelah kirim Anda mendapat <strong>kode lacak</strong>; pantau di menu Lacak.
          </li>
          <li>Balasan resmi (jika diminta pejabat) dibuat TU sebagai surat keluar terpisah.</li>
          <li>File: PDF/JPG/PNG, maks. 8 MB. Perihal &amp; tujuan diisi jelas.</li>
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
        <Input
          id="kontak"
          name="kontak"
          required
          autoComplete="tel"
          placeholder="08… atau nama@email.com"
        />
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
        <Textarea
          id="perihal"
          name="perihal"
          required
          placeholder="Contoh: Permohonan surat keterangan"
        />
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
        <p
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          role="alert"
        >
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
