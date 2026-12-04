import Link from "next/link";
import Image from "next/image";
import { Fraunces, Source_Sans_3 } from "next/font/google";
import { getOptionalUser } from "@/lib/session";
import { homeForRole } from "@/lib/rbac";
import "./home-landing.css";

export const instant = false;

const display = Fraunces({
  subsets: ["latin"],
  variable: "--font-home-display",
  display: "swap",
});

const body = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-home-body",
  display: "swap",
});

export default async function HomePage() {
  const user = await getOptionalUser();
  const kerja = user ? homeForRole(user.role, user.jabatan) : "/login";

  return (
    <main className={`home-landing ${display.variable} ${body.variable}`}>
      <div className="home-shell">
        <div className="home-grid" aria-hidden />

        <header className="home-nav">
          <Link href="/" className="home-brand">
            <Image src="/images/logo-unwahas.svg" alt="" width={40} height={40} priority />
            <span>Manajemen FT</span>
          </Link>
          <nav className="home-nav-links" aria-label="Navigasi publik">
            <Link href="/kirim">Kirim</Link>
            <Link href="/lacak">Lacak</Link>
            <Link href="/cek">Cek keaslian</Link>
            <Link href={kerja} className="home-nav-solid">
              {user ? "Ruang kerja" : "Masuk staf"}
            </Link>
          </nav>
        </header>

        <section className="home-hero">
          <div className="animate-fade-up">
            <p className="home-kicker">Fakultas Teknik · Unwahas</p>
            <h1>
              Manajemen <em>FT</em>
            </h1>
            <p className="home-lead">
              Layanan persuratan fakultas yang rapi: kirim softfile, lacak status, dan pastikan
              keaslian surat bertanda tangan digital.
            </p>
            <div className="home-cta">
              <Link href="/kirim" className="home-cta-primary">
                Kirim surat
              </Link>
              <Link href="/lacak" className="home-cta-ghost">
                Lacak status
              </Link>
            </div>
          </div>

          <div className="home-visual" aria-hidden>
            <div className="home-visual-glow" />
            <div className="home-visual-ring" />
            <Image src="/images/logo-unwahas.svg" alt="" width={280} height={280} priority />
          </div>
        </section>

        <section className="home-section">
          <h2 className="animate-fade-up">Layanan tanpa akun</h2>
          <p className="home-section-lead animate-fade-up-delay-1">
            Untuk mahasiswa, dosen, dan mitra di luar kampus. Tidak perlu masuk sebagai staf.
          </p>
          <div className="home-services animate-fade-up-delay-2">
            <Link href="/kirim">
              <em>01</em>
              <span>
                <strong>Kirim softfile</strong>
                <small>Serahkan berkas ke Tata Usaha lewat aplikasi.</small>
              </span>
              <i>→</i>
            </Link>
            <Link href="/lacak">
              <em>02</em>
              <span>
                <strong>Lacak surat</strong>
                <small>Pantau tahap proses dengan kode pelacakan.</small>
              </span>
              <i>→</i>
            </Link>
            <Link href="/cek">
              <em>03</em>
              <span>
                <strong>Cek keaslian</strong>
                <small>Pastikan dokumen bertanda tangan digital masih sah.</small>
              </span>
              <i>→</i>
            </Link>
          </div>

          <div className="home-staff">
            <div>
              <h2>Ruang kerja staf</h2>
              <p className="home-section-lead">
                Tata Usaha, pimpinan, dan kepegawaian mengelola surat serta aktivitas di dalam sistem.
              </p>
            </div>
            <div className="home-cta">
              <Link href={kerja} className="home-cta-primary">
                {user ? "Buka ruang kerja" : "Masuk staf"}
              </Link>
            </div>
          </div>
        </section>

        <footer className="home-footer">
          Fakultas Teknik · Universitas Wahid Hasyim · Sistem Manajemen FT
        </footer>
      </div>
    </main>
  );
}
