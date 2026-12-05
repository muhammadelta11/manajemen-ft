import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { isTU } from "@/lib/rbac";
import { canViewSurat } from "@/lib/surat-access";
import { formatDate, formatDateTime } from "@/lib/utils";
import { statusLabel } from "@/lib/surat-flow";
import { createAdminClient } from "@/lib/supabase/admin";
import { BerkasPreview } from "@/components/berkas-preview";
import { Badge } from "@/components/ui/badge";

export const instant = false;

export default async function ArsipDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const admin = createAdminClient();

  const { data: surat } = await admin
    .from("surat")
    .select(
      "id, nomor_surat, kode_tracking, perihal, tanggal_surat, status, asal_tujuan, jenis_surat, is_signed, file_arsip_key, file_arsip_mime, assigned_wd_id, created_by, updated_at, created_at",
    )
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!surat) notFound();
  if (!canViewSurat(user, surat)) notFound();

  const isKeluar = surat.jenis_surat === "keluar";
  const showBertanda = Boolean(isKeluar && surat.is_signed);
  const backHref = isKeluar ? "/arsip?rak=keluar" : "/arsip";

  const { data: ttd } = showBertanda
    ? await admin
        .from("surat_signature")
        .select("signed_at, penanda_nama")
        .eq("surat_id", id)
        .eq("tipe", "tanda_tangan")
        .order("signed_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    : { data: null };

  const berkasQs = showBertanda ? "final=1" : "";
  const previewUrl = `/api/surat/${id}/berkas${berkasQs ? `?${berkasQs}` : ""}`;
  const unduhUrl = `/api/surat/${id}/berkas?${berkasQs ? `${berkasQs}&` : ""}unduh=1`;

  const perluDistribusi = Boolean(isTU(user) && isKeluar && surat.status === "terbit");

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-0 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={backHref} className="text-sm font-semibold text-[var(--brand-deep)] underline">
          ← Kembali ke arsip
        </Link>
        <Badge>{statusLabel(surat.status)}</Badge>
      </div>

      {perluDistribusi ? (
        <section className="rounded-2xl border border-teal-200 bg-teal-50/80 p-4 sm:p-5">
          <h2 className="text-base font-bold text-teal-950">Cara kirim setelah TTD Dekan</h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-sm text-teal-950/90">
            <li>Unduh PDF bertanda di bawah (atau dari tombol unduh).</li>
            <li>Kirim file itu ke tujuan (email, WA, atau cetak &amp; serahkan).</li>
            <li>
              Buka detail surat aktif → tekan <strong>Terbitkan &amp; arsipkan</strong> agar status
              jadi arsip permanen.
            </li>
          </ol>
          <Link
            href={`/surat/${surat.id}`}
            className="mt-3 inline-flex h-10 items-center rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white"
          >
            Buka untuk distribusi / arsipkan
          </Link>
        </section>
      ) : null}

      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
          Arsip · Surat {isKeluar ? "keluar" : "masuk"}
        </p>
        <h1 className="font-display text-xl leading-snug sm:text-2xl">{surat.perihal}</h1>
        <p className="text-sm text-[var(--muted)]">
          {surat.kode_tracking ?? surat.nomor_surat}
          {surat.asal_tujuan ? ` · ${isKeluar ? "Kepada" : "Dari"} ${surat.asal_tujuan}` : null}
        </p>
        <p className="text-sm text-[var(--muted)]">
          Tanggal surat {formatDate(surat.tanggal_surat)}
          {isKeluar ? (
            <>
              {" · "}
              Keluar{" "}
              {formatDateTime(
                (ttd?.signed_at as string | null) ??
                  (surat.updated_at as string | null) ??
                  (surat.created_at as string | null),
              )}
            </>
          ) : (
            <> · Diperbarui {formatDateTime(surat.updated_at as string | null)}</>
          )}
        </p>
        {showBertanda && ttd?.penanda_nama ? (
          <p className="text-xs text-emerald-800">
            Ditandatangani {String(ttd.penanda_nama)} · menampilkan PDF bertanda
          </p>
        ) : null}
      </header>

      <div className="flex flex-wrap gap-2">
        <a
          href={unduhUrl}
          className="inline-flex h-10 items-center rounded-xl bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white"
        >
          Unduh {showBertanda ? "PDF bertanda" : "berkas"}
        </a>
        {!showBertanda && surat.file_arsip_key ? (
          <a
            href={previewUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-semibold"
          >
            Buka di tab baru
          </a>
        ) : showBertanda ? (
          <a
            href={previewUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-semibold"
          >
            Buka di tab baru
          </a>
        ) : null}
      </div>

      <section className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
        {surat.file_arsip_key || showBertanda ? (
          <BerkasPreview
            suratId={surat.id}
            mime={showBertanda ? "application/pdf" : (surat.file_arsip_mime as string | null)}
            final={showBertanda}
          />
        ) : (
          <p className="p-8 text-center text-sm text-[var(--muted)]">Berkas tidak tersedia.</p>
        )}
      </section>
    </div>
  );
}
