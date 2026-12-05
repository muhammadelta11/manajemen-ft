import { requireUser } from "@/lib/session";
import { isDekan, isWakilDekan } from "@/lib/rbac";
import { formatDate } from "@/lib/utils";
import { statusLabel } from "@/lib/surat-flow";
import { PageHeader } from "@/components/page-header";
import { PushEnableCard } from "@/components/push-enable";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  markNonStickyNotificationsRead,
  purgeResolvedStickyNotifications,
  purgeStaleActionNotifications,
} from "@/lib/notifications";
import { isStickyNotificationType } from "@/lib/task-notifications";

export const instant = false;

const JENIS: Record<string, string> = {
  surat_aplikasi: "Masuk",
  surat_menunggu_dekan: "Tugas",
  disposisi_baru: "Tugas",
  disposisi_dibuat: "Disposisi",
  tindak_lanjut_selesai: "Tindak lanjut",
  verifikasi_surat: "Tugas",
  surat_pengesahan: "Tugas",
  surat_revisi: "Revisi",
  ttd_dekan: "Tanda tangan",
  surat_disahkan: "Keluar",
  alur_surat: "Alur",
};

type TugasRow = {
  id: string;
  nomor_surat: string;
  perihal: string;
  status: string;
  jenis_surat: string;
};

export default async function NotifikasiPage() {
  const user = await requireUser();
  const admin = createAdminClient();

  // Bersihkan notifikasi tugas/konfirmasi yang suratnya sudah TTD/paraf/selesai
  await purgeStaleActionNotifications(user.id);
  await purgeResolvedStickyNotifications(user.id);
  // Hanya tandai dibaca notifikasi biasa — penugasan WD/Dekan tetap menyala
  await markNonStickyNotificationsRead(user.id);

  const { data: items } = await admin
    .from("notifications")
    .select("id, tipe, judul, pesan, link_path, created_at, read_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  let tugas: TugasRow[] = [];
  if (isDekan(user)) {
    const { data } = await admin
      .from("surat")
      .select("id, nomor_surat, perihal, status, jenis_surat")
      .in("status", ["menunggu_dekan", "pengesahan_dekan"])
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(20);
    tugas = (data ?? []) as TugasRow[];
  } else if (isWakilDekan(user)) {
    const { data } = await admin
      .from("surat")
      .select("id, nomor_surat, perihal, status, jenis_surat")
      .eq("assigned_wd_id", user.id)
      .in("status", ["di_wd", "verifikasi_wd"])
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(20);
    tugas = (data ?? []) as TugasRow[];
  }

  // Sticky belum diproses tetap tampil; ttd_dekan & sticky terbaca disembunyikan
  const visible = (items ?? []).filter((item) => {
    const tipe = String(item.tipe);
    if (tipe === "ttd_dekan") return false;
    if (!isStickyNotificationType(tipe)) return true;
    return !item.read_at;
  });

  const stickyUnread = visible.filter(
    (item) => !item.read_at && isStickyNotificationType(String(item.tipe)),
  ).length;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        eyebrow="Kotak masuk"
        title="Notifikasi"
        description={
          stickyUnread || tugas.length
            ? `${Math.max(stickyUnread, tugas.length)} tugas menunggu tindakan`
            : "Tidak ada tugas menunggu"
        }
      />

      {tugas.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-[var(--ink)]">Menunggu Anda</h2>
          <ul className="overflow-hidden rounded-2xl border border-amber-200 bg-amber-50/60">
            {tugas.map((s) => (
              <li key={s.id} className="border-b border-amber-200/80 last:border-0">
                <Link
                  href={`/surat/${s.id}`}
                  className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-amber-100/50"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--ink)]">{s.perihal}</p>
                    <p className="truncate text-xs text-[var(--muted)]">{s.nomor_surat}</p>
                  </div>
                  <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-amber-900">
                    {statusLabel(s.status)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-xs text-[var(--muted)]">
            Badge tugas tidak hilang sampai Anda{" "}
            {isDekan(user) ? "disposisi / TTD" : "paraf / tindak lanjut"}.
          </p>
        </section>
      ) : null}

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-white px-4 py-3">
        <p className="text-sm text-[var(--ink)]">Pemberitahuan di perangkat</p>
        <PushEnableCard compact />
      </div>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--line)] px-4 py-12 text-center text-sm text-[var(--muted)]">
          Belum ada notifikasi.
        </p>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          {visible.map((item) => {
            const sticky = isStickyNotificationType(String(item.tipe));
            const belum = !item.read_at;
            const isi = (
              <span className="flex items-start gap-3 px-4 py-3">
                <span className="mt-0.5 w-24 shrink-0 text-xs font-semibold text-[var(--brand-deep)]">
                  {JENIS[item.tipe] ?? "Umum"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-semibold text-[var(--ink)]">{item.judul}</span>
                    <span className="shrink-0 text-xs text-[var(--muted)]">
                      {formatDate(item.created_at)}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-[var(--muted)]">{item.pesan}</span>
                  {sticky && belum ? (
                    <span className="mt-1 inline-block text-[10px] font-bold uppercase tracking-wide text-amber-800">
                      Belum diproses
                    </span>
                  ) : null}
                </span>
                {belum ? (
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--brass)]" />
                ) : null}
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
