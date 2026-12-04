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
              Fakultas Teknik kini melayani surat-menyurat secara digital—paperless, efisien, dan
              aman dari pemalsuan. Status surat bisa dipantau online, tanpa harus ke TU hanya untuk
              bertanya.
            </p>
            <div className="home-cta">
              <Link href="/kirim" className="home-cta-primary">
                Mulai surat digital
              </Link>
              <Link href="/cek" className="home-cta-ghost">
                Cek keaslian
              </Link>
            </div>
          </div>

          <div className="home-visual" aria-hidden>
            <div className="home-visual-glow" />
            <div className="home-visual-ring" />
            <Image src="/images/logo-unwahas.svg" alt="" width={280} height={280} priority />
          </div>
        </section>

        <section className="home-section home-shift">
          <p className="home-kicker animate-fade-up">Transformasi pelayanan</p>
          <h2 className="animate-fade-up">Fakultas Teknik beralih ke persuratan digital</h2>
          <p className="home-section-lead animate-fade-up-delay-1">
            Kami mendorong layanan surat-menyurat yang efisien dan efektif: kirim softfile, pantau
            proses dari mana saja, dan verifikasi dokumen bertanda tangan digital. Ini langkah
            paperless sekaligus penguatan keamanan anti-palsu di lingkungan fakultas.
          </p>
          <ul className="home-pillars animate-fade-up-delay-2">
            <li>
              <strong>Tanpa antre status</strong>
              <span>Lacak kesiapan surat online—tidak perlu datang ke TU hanya untuk bertanya.</span>
            </li>
            <li>
              <strong>Paperless &amp; rapi</strong>
              <span>Alur digital menekan waktu, kertas, dan biaya administrasi.</span>
            </li>
            <li>
              <strong>Anti pemalsuan</strong>
              <span>QR dan sidik dokumen menjaga keaslian surat keluar fakultas.</span>
            </li>
          </ul>
          <p className="home-invite animate-fade-up-delay-2">
            Mari beralih ke surat digital yang aman. Gunakan layanan di bawah—tanpa akun staf.
          </p>
        </section>

        <section className="home-section">
          <h2 className="animate-fade-up">Layanan publik</h2>
          <p className="home-section-lead animate-fade-up-delay-1">
            Untuk mahasiswa, dosen, dan mitra. Cukup buka tautan—tanpa masuk sebagai staf.
          </p>
          <div className="home-services animate-fade-up-delay-2">
            <Link href="/kirim">
              <em>01</em>
              <span>
                <strong>Kirim surat digital</strong>
                <small>Serahkan softfile ke Tata Usaha melalui aplikasi.</small>
              </span>
              <i>→</i>
            </Link>
            <Link href="/lacak">
              <em>02</em>
              <span>
                <strong>Lacak status</strong>
                <small>Pantau tahap proses dengan kode pelacakan.</small>
              </span>
              <i>→</i>
            </Link>
            <Link href="/cek">
              <em>03</em>
              <span>
                <strong>Cek keaslian</strong>
                <small>Pastikan dokumen resmi masih sah dan tidak dimanipulasi.</small>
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
          Fakultas Teknik · Universitas Wahid Hasyim · Persuratan digital · Manajemen FT
        </footer>
      </div>
    </main>
  );
}
