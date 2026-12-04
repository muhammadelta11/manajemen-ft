import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { computeSignatureHash, type SignPayload } from "@/lib/sign";
import { statusPublicLabel } from "@/lib/surat-flow";
import type { SuratSignatureRow } from "@/lib/types";
import { CekUploadForm } from "@/components/cek-upload-form";

export const instant = false;

export default async function CekKeaslianPage({
  searchParams,
}: {
  searchParams: Promise<{ kode?: string; mode?: string; token?: string }>;
}) {
  const sp = await searchParams;
  const code = sp.kode?.trim().toUpperCase();
  const mode = sp.mode === "upload" ? "upload" : "scan";
  const tokenHint = sp.token?.trim() ?? "";

  let result: {
    perihal: string;
    nomor: string;
    status: string;
    signed: boolean;
    intact: boolean;
    penanda: string | null;
    waktu: string | null;
    token: string | null;
    suratId: string;
    parafOk: boolean;
    parafOleh: string | null;
  } | null = null;
  let missing = false;
  let masukHint = false;

  if (code && mode === "scan") {
    if (code.startsWith("FT-M-")) {
      masukHint = true;
      missing = true;
    }
    const admin = createAdminClient();
    const { data: surat } = masukHint
      ? { data: null }
      : await admin
          .from("surat")
          .select("id, perihal, nomor_surat, status, is_signed, jenis_surat")
          .eq("kode_tracking", code)
          .eq("jenis_surat", "keluar")
          .is("deleted_at", null)
          .maybeSingle();

    if (!surat) missing = true;
    else {
      const [{ data: sig }, { data: paraf }] = await Promise.all([
        admin
          .from("surat_signature")
          .select("*")
          .eq("surat_id", surat.id)
          .eq("tipe", "tanda_tangan")
          .order("signed_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from("surat_signature")
          .select("penanda_nama, penanda_jabatan, is_valid, paraf_image")
          .eq("surat_id", surat.id)
          .eq("tipe", "paraf")
          .order("signed_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      const row = sig as SuratSignatureRow | null;
      let intact = false;
      if (row) {
        try {
          intact = row.is_valid && computeSignatureHash(row.payload as SignPayload) === row.hash_sha256;
        } catch {
          intact = false;
        }
      }
      result = {
        perihal: surat.perihal as string,
        nomor: surat.nomor_surat as string,
        status: surat.status as string,
        signed: Boolean(surat.is_signed) && Boolean(row),
        intact,
        penanda: row?.penanda_nama ?? null,
        waktu: row?.signed_at ?? null,
        token: row?.token ?? null,
        suratId: surat.id as string,
        parafOk: Boolean(paraf?.is_valid && paraf?.paraf_image),
        parafOleh: paraf
          ? [paraf.penanda_jabatan, paraf.penanda_nama].filter(Boolean).join(" · ")
          : null,
      };
    }
  }

  return (
    <main className="min-h-screen bg-[linear-gradient(160deg,#07151d,#0b2230_55%,#0d9488)] px-4 py-12">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 text-center text-white">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-[#c9a227]">
            Fakultas Teknik · Universitas Wahid Hasyim
          </p>
          <h1 className="font-display mt-2 text-3xl">Cek surat keluar</h1>
          <p className="mt-1 text-sm text-white/70">
            Pastikan surat yang dikeluarkan fakultas sah: paraf WD + TTD Dekan, isi tidak diubah.
          </p>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2 rounded-2xl bg-white/10 p-1">
          <Link
            href="/cek"
            className={`rounded-xl px-3 py-2 text-center text-sm font-semibold ${
              mode === "scan" ? "bg-white text-[#0b3d4a]" : "text-white/80"
            }`}
          >
            Scan / kode
          </Link>
          <Link
            href="/cek?mode=upload"
            className={`rounded-xl px-3 py-2 text-center text-sm font-semibold ${
              mode === "upload" ? "bg-white text-[#0b3d4a]" : "text-white/80"
            }`}
          >
            Upload berkas
          </Link>
        </div>

        {mode === "upload" ? (
          <CekUploadForm defaultKode={code ?? ""} defaultToken={tokenHint} />
        ) : (
          <>
            <form className="flex gap-2 rounded-2xl bg-white p-2" action="/cek" method="get">
              <input type="hidden" name="mode" value="scan" />
              <input
                name="kode"
                defaultValue={code ?? ""}
                placeholder="FT-K-2026-ABC123"
                className="h-11 flex-1 rounded-xl px-3 text-sm uppercase outline-none"
              />
              <button
                type="submit"
                className="h-11 rounded-xl bg-[#0b3d4a] px-5 text-sm font-semibold text-white"
              >
                Periksa
              </button>
            </form>

            {missing ? (
              <p className="mt-5 rounded-2xl bg-white p-5 text-center text-sm text-rose-700">
                {masukHint
                  ? "Kode FT-M untuk surat masuk. Cek keabsahan hanya untuk surat keluar (FT-K). Lacak masuk di /lacak."
                  : "Kode surat keluar tidak ditemukan. Pastikan memakai FT-K-… dari surat yang sudah diterbitkan."}
              </p>
            ) : null}

            {result ? (
              <div className="mt-5 rounded-2xl bg-white p-6">
                <p
                  className={`text-lg font-bold ${
                    result.signed && result.intact && result.parafOk
                      ? "text-emerald-700"
                      : "text-amber-800"
                  }`}
                >
                  {result.signed && result.intact && result.parafOk
                    ? "Surat keluar SAH"
                    : result.signed && result.intact
                      ? "TTD Dekan sah · paraf WD belum"
                      : result.signed
                        ? "Tanda tangan tidak cocok"
                        : "Belum ditandatangani Dekan"}
                </p>
                <p className="mt-2 font-medium">{result.perihal}</p>
                <p className="text-sm text-stone-500">
                  {result.nomor} · {statusPublicLabel(result.status)}
                </p>
                <ul className="mt-3 space-y-1 text-sm">
                  <li className={result.parafOk ? "text-emerald-800" : "text-amber-800"}>
                    {result.parafOk ? "✓" : "○"} Paraf WD
                    {result.parafOleh ? ` — ${result.parafOleh}` : ""}
                  </li>
                  <li className={result.signed && result.intact ? "text-emerald-800" : "text-amber-800"}>
                    {result.signed && result.intact ? "✓" : "○"} TTD Dekan
                    {result.penanda ? ` — ${result.penanda}` : ""}
                    {result.waktu ? ` · ${new Date(result.waktu).toLocaleString("id-ID")}` : ""}
                  </li>
                </ul>
                <div className="mt-4 flex flex-wrap gap-3 text-sm font-semibold">
                  {result.token && result.intact ? (
                    <Link href={`/verifikasi/${result.token}`} className="text-teal-800 underline">
                      Lihat dokumen asli
                    </Link>
                  ) : null}
                  <Link
                    href={`/cek?mode=upload${code ? `&kode=${encodeURIComponent(code)}` : ""}${
                      result.token ? `&token=${encodeURIComponent(result.token)}` : ""
                    }`}
                    className="text-stone-700 underline"
                  >
                    Bandingkan dengan upload PDF
                  </Link>
                </div>
              </div>
            ) : null}
          </>
        )}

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
