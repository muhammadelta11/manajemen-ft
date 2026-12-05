import { createAdminClient } from "@/lib/supabase/admin";
import { statusPublicLabel } from "@/lib/surat-flow";
import type { SuratTrackingRow } from "@/lib/types";
import { PublicHomeLink } from "@/components/public-home-link";
import { clientIp, tryRateLimit } from "@/lib/rate-limit";

export const instant = false;

export default async function LacakPage({
  searchParams,
}: {
  searchParams: Promise<{ kode?: string }>;
}) {
  const { kode } = await searchParams;
  const code = kode?.trim().toUpperCase();

  type SuratLite = {
    id: string;
    nomor_surat: string;
    perihal: string;
    jenis_surat: string;
    status: string;
    tanggal_surat: string;
    kode_tracking: string | null;
  };

  let surat: SuratLite | null = null;
  let events: SuratTrackingRow[] = [];
  let notFound = false;
  let rateLimited = false;

  if (code) {
    const ip = await clientIp();
    if (
      !tryRateLimit(`lacak:${ip}`, {
        limit: 30,
        windowMs: 10 * 60 * 1000,
      })
    ) {
      rateLimited = true;
    } else {
      const admin = createAdminClient();
      const { data } = await admin
        .from("surat")
        .select("id, nomor_surat, perihal, jenis_surat, status, tanggal_surat, kode_tracking")
        .eq("kode_tracking", code)
        .is("deleted_at", null)
        .maybeSingle();
      surat = data as SuratLite | null;
      if (surat) {
        const { data: tr } = await admin
          .from("surat_tracking")
          .select("*")
          .eq("surat_id", surat.id)
          .eq("is_public", true)
          .order("created_at", { ascending: false });
        events = (tr as SuratTrackingRow[] | null) ?? [];
      } else {
        notFound = true;
      }
    }
  }

  return (
    <main className="min-h-screen bg-[linear-gradient(160deg,#07151d,#0b2230_55%,#0d9488)] px-4 pb-12 pt-[max(3rem,calc(1rem+env(safe-area-inset-top,0px)))]">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 text-center text-white">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-[#c9a227]">
            Fakultas Teknik · Universitas Wahid Hasyim
          </p>
          <h1 className="font-display mt-2 text-3xl">Lacak Surat</h1>
          <p className="mt-1 text-sm text-white/70">
            Masukkan kode pelacakan (resi) untuk melihat status surat Anda.
          </p>
        </div>

        <form className="flex gap-2 rounded-2xl bg-white p-2 shadow-xl" action="/lacak" method="get">
          <input
            name="kode"
            defaultValue={code ?? ""}
            placeholder="Contoh: FT-M-2026-ABC123"
            className="h-11 flex-1 rounded-xl border-0 bg-transparent px-3 text-sm uppercase outline-none"
          />
          <button
            type="submit"
            className="h-11 rounded-xl bg-[#0b3d4a] px-5 text-sm font-semibold text-white"
          >
            Lacak
          </button>
        </form>

        {rateLimited ? (
          <div className="mt-5 rounded-2xl bg-white p-6 text-center shadow-xl">
            <p className="font-semibold text-amber-800">Terlalu banyak pencarian</p>
            <p className="mt-1 text-sm text-stone-600">
              Coba lagi beberapa menit lagi.
            </p>
          </div>
        ) : null}

        {notFound ? (
          <div className="mt-5 rounded-2xl bg-white p-6 text-center shadow-xl">
            <p className="font-semibold text-rose-700">Kode tidak ditemukan</p>
            <p className="mt-1 text-sm text-stone-600">
              Periksa kembali kode pelacakan Anda.
            </p>
          </div>
        ) : null}

        {surat ? (
          <div className="mt-5 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs text-stone-500">{surat.kode_tracking}</span>
              <span className="rounded-full bg-teal-100 px-3 py-1 text-xs font-semibold text-teal-900">
                {statusPublicLabel(surat.status)}
              </span>
            </div>
            <h2 className="mt-2 text-lg font-bold">{surat.perihal}</h2>
            <p className="text-sm capitalize text-stone-500">
              Surat {surat.jenis_surat} · {new Date(surat.tanggal_surat).toLocaleDateString("id-ID")}
            </p>

            <ol className="mt-5 space-y-4 border-l-2 border-teal-100 pl-5">
              {events.map((e) => {
                const judulLower = e.judul.toLowerCase();
                // Catatan disposisi/tindak lanjut hanya untuk WD internal — di lacak cukup posisi.
                const hideKet =
                  judulLower.includes("didisposisikan") ||
                  judulLower.includes("tindak lanjut wakil dekan") ||
                  judulLower.includes("catatan disposisi") ||
                  judulLower.includes("catatan tindak lanjut");
                return (
                  <li key={e.id} className="relative">
                    <span className="absolute -left-[26px] top-1 h-3 w-3 rounded-full border-2 border-white bg-teal-700" />
                    <p className="font-medium">{e.judul}</p>
                    {!hideKet && e.keterangan ? (
                      <p className="text-sm text-stone-600">{e.keterangan}</p>
                    ) : null}
                    <p className="mt-0.5 text-xs text-stone-400">
                      {new Date(e.created_at).toLocaleString("id-ID")}
                    </p>
                  </li>
                );
              })}
              {events.length === 0 ? (
                <li className="text-sm text-stone-500">Belum ada pembaruan.</li>
              ) : null}
            </ol>
          </div>
        ) : null}

        <PublicHomeLink
          links={[
            { href: "/kirim", label: "Kirim surat" },
            { href: "/cek", label: "Cek keaslian" },
            { href: "/login", label: "Masuk staf" },
          ]}
        />
      </div>
    </main>
  );
}
