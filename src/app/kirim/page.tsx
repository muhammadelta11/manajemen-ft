import { Suspense } from "react";
import type { Metadata } from "next";
import { KirimAplikasi } from "@/components/kirim-aplikasi";
import { PublicHomeLink } from "@/components/public-home-link";

export const instant = false;

export const metadata: Metadata = {
  title: "Kirim Surat — Fakultas Teknik",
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
        <p className="mt-1 text-center text-sm text-white/70">
          Softfile masuk ke antrean Tata Usaha. Bukan chat — Anda dapat kode lacak setelah kirim.
        </p>

        <ol className="mb-5 mt-4 space-y-2 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-sm text-white/90">
          <li className="flex gap-2">
            <span className="font-bold text-[#c9a227]">1.</span>
            <span>Isi data &amp; unggah PDF/foto surat → dapat kode pelacakan.</span>
          </li>
          <li className="flex gap-2">
            <span className="font-bold text-[#c9a227]">2.</span>
            <span>TU sortir &amp; teruskan ke pejabat bila perlu (disposisi / balasan).</span>
          </li>
          <li className="flex gap-2">
            <span className="font-bold text-[#c9a227]">3.</span>
            <span>
              Pantau di{" "}
              <a href="/lacak" className="font-semibold underline underline-offset-2">
                Lacak
              </a>{" "}
              dengan kode. Balasan resmi (jika ada) lewat TU, bukan di halaman ini.
            </span>
          </li>
        </ol>

        <p className="mb-4 text-center text-xs text-white/55">
          Surat kertas tetap diserahkan ke loket TU — halaman ini hanya untuk softfile.
        </p>

        <Suspense fallback={null}>
          <KirimAplikasi />
        </Suspense>
        <PublicHomeLink
          links={[
            { href: "/lacak", label: "Lacak surat" },
            { href: "/cek", label: "Cek keaslian" },
          ]}
        />
      </div>
    </main>
  );
}
