import type { Metadata } from "next";
import Link from "next/link";
import { KirimAplikasi } from "@/components/kirim-aplikasi";

export const instant = false;

export const metadata: Metadata = {
  title: "Kirim Surat — Fakultas Teknik",
  manifest: "/kirim.webmanifest",
  appleWebApp: { capable: true, title: "Kirim Surat" },
};

export default function KirimPage() {
  return (
    <main className="min-h-screen bg-[linear-gradient(160deg,#07151d,#0b2230_55%,#0d9488)] px-4 py-10">
      <div className="mx-auto max-w-md">
        <p className="text-center text-[11px] font-semibold uppercase tracking-[0.28em] text-[#c9a227]">
          Fakultas Teknik · Unwahas
        </p>
        <h1 className="font-display mt-2 text-center text-3xl text-white">Kirim surat</h1>
        <p className="mb-5 mt-1 text-center text-sm text-white/70">
          Softfile untuk Tata Usaha. Surat kertas tetap diserahkan langsung ke loket.
        </p>
        <KirimAplikasi />
        <p className="mt-4 text-center text-xs text-white/70">
          <Link href="/cek" className="underline">
            Cek keaslian surat
          </Link>
          {" · "}
          <Link href="/lacak" className="underline">
            Lacak
          </Link>
        </p>
      </div>
    </main>
  );
}
