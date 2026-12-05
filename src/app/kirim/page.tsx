import type { Metadata } from "next";
import { KirimAplikasi } from "@/components/kirim-aplikasi";
import { PublicHomeLink } from "@/components/public-home-link";

export const instant = false;

export const metadata: Metadata = {
  title: "Kirim Surat — Fakultas Teknik",
  manifest: "/kirim.webmanifest",
  appleWebApp: { capable: true, title: "Kirim Surat" },
};

export default function KirimPage() {
  return (
    <main className="min-h-screen bg-[linear-gradient(160deg,#07151d,#0b2230_55%,#0d9488)] px-4 pb-10 pt-[max(2.5rem,calc(1rem+env(safe-area-inset-top,0px)))]">
      <div className="mx-auto max-w-md">
        <p className="text-center text-[11px] font-semibold uppercase tracking-[0.28em] text-[#c9a227]">
          Fakultas Teknik · Unwahas
        </p>
        <h1 className="font-display mt-2 text-center text-3xl text-white">Kirim surat</h1>
        <p className="mb-5 mt-1 text-center text-sm text-white/70">
          Softfile untuk Tata Usaha. Surat kertas tetap diserahkan langsung ke loket.
        </p>
        <KirimAplikasi />
        <PublicHomeLink
          links={[
            { href: "/cek", label: "Cek keaslian" },
            { href: "/lacak", label: "Lacak" },
          ]}
        />
      </div>
    </main>
  );
}
