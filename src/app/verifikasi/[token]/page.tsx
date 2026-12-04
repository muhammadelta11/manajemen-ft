import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { computeSignatureHash, type SignPayload } from "@/lib/sign";
import type { SuratSignatureRow } from "@/lib/types";
import { PublicHomeLink } from "@/components/public-home-link";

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
    id: string;
    nomor_surat: string;
    perihal: string;
    kode_tracking: string | null;
    status: string;
    jenis_surat: string;
    is_signed: boolean;
    file_arsip_key: string | null;
    isi_teks_hash: string | null;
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
      .select(
        "id, nomor_surat, perihal, kode_tracking, status, jenis_surat, is_signed, file_arsip_key, isi_teks_hash",
      )
      .eq("id", row.surat_id)
      .maybeSingle();
    suratInfo = surat as SuratInfo | null;
  }

  const bisaTampilAsli =
    Boolean(suratInfo) &&
    integrityOk &&
    row?.tipe === "tanda_tangan" &&
    (["terbit", "arsip"].includes(suratInfo!.status) || Boolean(suratInfo!.is_signed));

  const signedUrl = bisaTampilAsli ? `/api/surat/${row!.surat_id}/signed` : null;

  return (
    <main className="min-h-screen bg-[linear-gradient(160deg,#07151d,#0b2230_55%,#0d9488)] px-4 py-8 sm:py-12">
      <div className={`mx-auto ${bisaTampilAsli ? "max-w-4xl" : "max-w-lg"}`}>
        <div className="mb-5 text-center text-white">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-[#c9a227]">
            Fakultas Teknik · Universitas Wahid Hasyim
          </p>
          <h1 className="font-display mt-2 text-3xl">Verifikasi Dokumen</h1>
          <p className="mt-1 text-sm text-white/70">
            {bisaTampilAsli
              ? "QR sah — menampilkan dokumen asli dari server fakultas"
              : "Hasil pindai QR pada surat resmi"}
          </p>
        </div>

        <div className="rounded-2xl bg-white p-5 shadow-xl sm:p-6">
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
                  {!integrityOk
                    ? "Keabsahan tidak terverifikasi"
                    : row.tipe === "tanda_tangan"
                      ? "Dokumen SAH"
                      : "Paraf internal tercatat"}
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  {!integrityOk
                    ? "Hash tidak cocok atau catatan telah dicabut."
                    : row.tipe === "tanda_tangan"
                      ? "Tanda tangan Dekan valid. Dokumen asli ditampilkan di bawah."
                      : "Ini paraf verifikasi internal Wakil Dekan, bukan pengesahan."}
                </p>
              </div>

              {suratInfo ? (
                <div className="mt-4 rounded-xl bg-stone-50 px-4 py-3 text-center text-sm">
                  <p className="font-semibold text-stone-900">{suratInfo.perihal}</p>
                  <p className="mt-0.5 text-stone-500">
                    {suratInfo.nomor_surat}
                    {suratInfo.kode_tracking ? ` · ${suratInfo.kode_tracking}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    {row.penanda_nama}
                    {row.penanda_jabatan ? ` · ${row.penanda_jabatan}` : ""} ·{" "}
                    {new Date(row.signed_at).toLocaleString("id-ID")}
                  </p>
                </div>
              ) : null}

              {signedUrl ? (
                <div className="mt-5 space-y-3">
                  <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-100">
                    <iframe
                      title="Dokumen asli bertanda"
                      src={signedUrl}
                      className="h-[min(78vh,920px)] w-full bg-white"
                    />
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <a
                      href={signedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-10 flex-1 items-center justify-center rounded-lg bg-[var(--brand-deep,#0b3d4a)] text-sm font-semibold text-white"
                    >
                      Buka / unduh dokumen asli
                    </a>
                    <Link
                      href={`/cek?token=${token}`}
                      className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-stone-300 text-sm font-semibold"
                    >
                      Bandingkan PDF lain
                    </Link>
                  </div>
                </div>
              ) : null}

              {!bisaTampilAsli && integrityOk ? (
                <dl className="mt-6 space-y-3 text-sm">
                  <Row label="Penanda tangan" value={row.penanda_nama} />
                  <Row label="Jabatan" value={row.penanda_jabatan} />
                  <Row
                    label="Jenis"
                    value={row.tipe === "tanda_tangan" ? "Tanda tangan" : "Paraf"}
                  />
                  <Row label="Waktu" value={new Date(row.signed_at).toLocaleString("id-ID")} />
                </dl>
              ) : null}
            </>
          )}

          <div className="border-t border-stone-100 pt-2">
            <PublicHomeLink
              tone="on-light"
              links={[
                { href: "/cek", label: "Cek keaslian" },
                { href: "/lacak", label: "Lacak" },
              ]}
            />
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
