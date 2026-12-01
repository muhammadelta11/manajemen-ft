import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { computeSignatureHash, type SignPayload } from "@/lib/sign";
import type { SuratSignatureRow } from "@/lib/types";

export const instant = false;

export default async function VerifikasiPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = createAdminClient();

  const { data: sig } = await admin
    .from("surat_signature")
    .select("*")
    .eq("token", token)
    .maybeSingle();

  const row = sig as SuratSignatureRow | null;

  type SuratInfo = {
    nomor_surat: string;
    perihal: string;
    kode_tracking: string | null;
    status: string;
    jenis_surat: string;
  };
  let suratInfo: SuratInfo | null = null;

  let integrityOk = false;
  if (row) {
    const payload = row.payload as SignPayload;
    try {
      integrityOk = row.is_valid && computeSignatureHash(payload) === row.hash_sha256;
    } catch {
      integrityOk = false;
    }
    const { data: surat } = await admin
      .from("surat")
      .select("nomor_surat, perihal, kode_tracking, status, jenis_surat")
      .eq("id", row.surat_id)
      .maybeSingle();
    suratInfo = surat as SuratInfo | null;
  }

  return (
    <main className="min-h-screen bg-[linear-gradient(160deg,#07151d,#0b2230_55%,#0d9488)] px-4 py-12">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 text-center text-white">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-[#c9a227]">
            Fakultas Teknik · Universitas Wahid Hasyim
          </p>
          <h1 className="font-display mt-2 text-3xl">Verifikasi Dokumen</h1>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-xl">
          {!row ? (
            <div className="text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-2xl">
                ✕
              </div>
              <h2 className="mt-3 text-xl font-bold text-rose-700">Tidak ditemukan</h2>
              <p className="mt-1 text-sm text-stone-600">
                Kode verifikasi tidak dikenali. Dokumen mungkin tidak sah atau tautan salah.
              </p>
            </div>
          ) : (
            <>
              <div className="text-center">
                <div
                  className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full text-2xl ${
                    integrityOk ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {integrityOk ? "✓" : "!"}
                </div>
                <h2
                  className={`mt-3 text-xl font-bold ${
                    integrityOk ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {integrityOk ? "Dokumen SAH" : "Keabsahan tidak terverifikasi"}
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  {integrityOk
                    ? "Tanda tangan digital valid dan cocok dengan isi dokumen."
                    : "Hash tidak cocok atau tanda tangan telah dicabut."}
                </p>
              </div>

              <dl className="mt-6 space-y-3 text-sm">
                <Row label="Penanda tangan" value={row.penanda_nama} />
                <Row label="Jabatan" value={row.penanda_jabatan} />
                <Row
                  label="Jenis"
                  value={row.tipe === "tanda_tangan" ? "Tanda tangan" : "Paraf"}
                />
                <Row label="Waktu" value={new Date(row.signed_at).toLocaleString("id-ID")} />
                {suratInfo ? (
                  <>
                    <Row label="Nomor surat" value={suratInfo.nomor_surat} />
                    <Row label="Perihal" value={suratInfo.perihal} />
                    <Row label="Kode pelacakan" value={suratInfo.kode_tracking ?? "—"} mono />
                  </>
                ) : null}
                <Row label="Hash SHA-256" value={row.hash_sha256} mono small />
              </dl>

              {suratInfo && ["terbit", "arsip"].includes(suratInfo.status) ? (
                <a
                  href={`/api/surat/${row.surat_id}/signed`}
                  className="mt-5 inline-flex h-10 w-full items-center justify-center rounded-lg bg-[var(--brand-deep,#0b3d4a)] text-sm font-semibold text-white"
                >
                  Lihat dokumen pengesahan
                </a>
              ) : null}
            </>
          )}

          <div className="mt-5 flex justify-center gap-4 border-t pt-4 text-xs text-stone-500">
            <Link href="/lacak" className="underline">
              Lacak surat
            </Link>
            <Link href="/login" className="underline">
              Masuk sistem
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}

function Row({
  label,
  value,
  mono,
  small,
}: {
  label: string;
  value: string;
  mono?: boolean;
  small?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-stone-100 pb-2 last:border-0 sm:flex-row sm:justify-between">
      <dt className="font-semibold text-stone-500">{label}</dt>
      <dd
        className={`text-stone-900 sm:text-right ${mono ? "font-mono" : ""} ${
          small ? "break-all text-[10px]" : ""
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
