import Link from "next/link";
import { CekUploadForm } from "@/components/cek-upload-form";
import { CekQrScan } from "@/components/cek-qr-scan";

export const instant = false;

export default async function CekKeaslianPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; token?: string }>;
}) {
  const sp = await searchParams;
  const mode = sp.mode === "scan" ? "scan" : "upload";
  const tokenHint = sp.token?.trim() ?? "";

  return (
    <main className="min-h-screen bg-[linear-gradient(160deg,#07151d,#0b2230_55%,#0d9488)] px-4 py-12">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 text-center text-white">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-[#c9a227]">
            Fakultas Teknik · Universitas Wahid Hasyim
          </p>
          <h1 className="font-display mt-2 text-3xl">Cek surat keluar</h1>
          <p className="mt-1 text-sm text-white/70">
            {mode === "scan"
              ? "Pindai QR untuk membuka dan mengunduh dokumen asli."
              : "Unggah PDF untuk memeriksa keaslian isi dokumen."}
          </p>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2 rounded-2xl bg-white/10 p-1">
          <Link
            href="/cek"
            className={`rounded-xl px-3 py-2 text-center text-sm font-semibold ${
              mode === "upload" ? "bg-white text-[#0b3d4a]" : "text-white/80"
            }`}
          >
            Upload dokumen
          </Link>
          <Link
            href="/cek?mode=scan"
            className={`rounded-xl px-3 py-2 text-center text-sm font-semibold ${
              mode === "scan" ? "bg-white text-[#0b3d4a]" : "text-white/80"
            }`}
          >
            Pindai QR
          </Link>
        </div>

        {mode === "scan" ? <CekQrScan /> : <CekUploadForm hiddenToken={tokenHint} />}

        <p className="mt-6 text-center text-xs text-white/70">
          <Link href="/lacak" className="underline">
            Lacak proses surat
          </Link>
          {" · "}
          <Link href="/kirim" className="underline">
            Kirim surat
          </Link>
        </p>
      </div>
    </main>
  );
}
