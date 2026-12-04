import { requireUser } from "@/lib/session";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { PushEnableCard } from "@/components/push-enable";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";

export const instant = false;

const JENIS: Record<string, string> = {
  surat_aplikasi: "Masuk",
  surat_menunggu_dekan: "Masuk",
  disposisi_baru: "Disposisi",
  disposisi_dibuat: "Disposisi",
  tindak_lanjut_selesai: "Tindak lanjut",
  verifikasi_surat: "Keluar",
  surat_pengesahan: "Keluar",
  surat_revisi: "Revisi",
  ttd_dekan: "Tanda tangan",
  surat_disahkan: "Keluar",
};

export default async function NotifikasiPage() {
  const user = await requireUser();
  const admin = createAdminClient();

  const { data: items } = await admin
    .from("notifications")
    .select("id, tipe, judul, pesan, link_path, created_at, read_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(40);

  const belum = (items ?? []).filter((item) => !item.read_at).length;

  await admin.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        eyebrow="Kotak masuk"
        title="Notifikasi"
        description={belum ? `${belum} pemberitahuan baru` : "Tidak ada pemberitahuan baru"}
      />

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-white px-4 py-3">
        <p className="text-sm text-[var(--ink)]">Pemberitahuan di perangkat</p>
        <PushEnableCard compact />
      </div>

      {(items ?? []).length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--line)] px-4 py-12 text-center text-sm text-[var(--muted)]">
          Belum ada notifikasi.
        </p>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          {(items ?? []).map((item) => {
            const isi = (
              <span className="flex items-start gap-3 px-4 py-3">
                <span className="mt-0.5 w-24 shrink-0 text-xs font-semibold text-[var(--brand-deep)]">
                  {JENIS[item.tipe] ?? "Umum"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-semibold text-[var(--ink)]">{item.judul}</span>
                    <span className="shrink-0 text-xs text-[var(--muted)]">{formatDate(item.created_at)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-[var(--muted)]">{item.pesan}</span>
                </span>
                {!item.read_at ? <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--brass)]" /> : null}
              </span>
            );
            return (
              <li key={item.id} className="border-b border-[var(--line)] last:border-0">
                {item.link_path ? (
                  <Link href={item.link_path} className="block hover:bg-[var(--mist)]">
                    {isi}
                  </Link>
                ) : (
                  isi
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
