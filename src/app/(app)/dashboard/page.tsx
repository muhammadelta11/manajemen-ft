import {
  ManajemenFTHome,
  type MftActivity,
  type MftQuickAction,
  type MftStat,
} from "@/components/ManajemenFTDashboard";
import { requireUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SessionUser } from "@/lib/rbac";

export const instant = false;

export default async function DashboardPage() {
  // requireUser di-cache bersama layout — tidak dobel round-trip
  const user = await requireUser();
  const data = await buildDashboard(user);
  return (
    <ManajemenFTHome
      primaryCta={data.primaryCta}
      stats={data.stats}
      quickActions={data.quickActions}
      activities={data.activities}
      attentionText={data.attentionText}
    />
  );
}

function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "baru saja";
  if (mins < 60) return `${mins} menit lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  return `${Math.floor(hours / 24)} hari lalu`;
}

async function buildDashboard(user: SessionUser) {
  const admin = createAdminClient();

  const [{ count: notifUnread }, { data: recent }] = await Promise.all([
    admin
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("read_at", null),
    admin
      .from("notifications")
      .select("judul, pesan, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(3),
  ]);

  const tones: MftActivity["tone"][] = ["green", "blue", "gray"];
  const activities: MftActivity[] =
    recent && recent.length > 0
      ? recent.map((n, i) => ({
          title: n.judul,
          detail: n.pesan,
          time: relativeTime(n.created_at),
          tone: tones[i % tones.length],
        }))
      : [
          {
            title: "Sistem siap digunakan",
            detail: "Manajemen FT · Supabase",
            time: "baru saja",
            tone: "green",
          },
        ];

  const unread = notifUnread ?? 0;

  if (user.role === "admin_arsip" || user.role === "super_admin") {
    const berjalan = [
      "menunggu_dekan",
      "di_wd",
      "kembali_tu",
      "draf",
      "verifikasi_wd",
      "revisi",
      "pengesahan_dekan",
      "terbit",
    ];
    const [masuk, keluar, menunggu, open] = await Promise.all([
      admin.from("surat").select("id", { count: "exact", head: true }).eq("jenis_surat", "masuk").is("deleted_at", null),
      admin.from("surat").select("id", { count: "exact", head: true }).eq("jenis_surat", "keluar").is("deleted_at", null),
      admin.from("surat").select("id", { count: "exact", head: true }).eq("status", "menunggu_dekan").is("deleted_at", null),
      admin.from("surat").select("id", { count: "exact", head: true }).in("status", berjalan).is("deleted_at", null),
    ]);

    const stats: MftStat[] = [
      { label: "Surat Masuk", value: masuk.count ?? 0, delta: "Arsip masuk", icon: "file", tone: "blue", href: "/surat?kotak=masuk" },
      { label: "Surat Keluar", value: keluar.count ?? 0, delta: "Arsip keluar", icon: "send", tone: "green", href: "/surat?kotak=keluar" },
      { label: "Menunggu Dekan", value: menunggu.count ?? 0, delta: "Perlu disposisi", icon: "clipboard", tone: "purple", href: "/disposisi" },
      { label: "Surat Berjalan", value: open.count ?? 0, delta: "Dalam proses", icon: "check", tone: "orange", href: "/surat" },
      { label: "Notifikasi Baru", value: unread, delta: unread ? "Belum dibaca" : "Tidak ada baru", icon: "bell", tone: "teal", href: "/notifikasi" },
    ];

    const quickActions: MftQuickAction[] =
      user.role === "admin_arsip"
        ? [
            { label: "Scan Kertas", desc: "Foto surat hardfile", href: "/surat/scan", icon: "plus", tone: "blue" },
            { label: "Meja Surat", desc: "Kelola semua surat", href: "/surat", icon: "file", tone: "green" },
            { label: "Surat Keluar", desc: "Upload PDF & ajukan", href: "/surat/baru?jenis=keluar", icon: "send", tone: "purple" },
            { label: "Templat Surat", desc: "Pasang jenis surat TU", href: "/template", icon: "file", tone: "teal" },
            { label: "Arsip Surat", desc: "Masuk dan keluar per rak", href: "/arsip", icon: "file", tone: "orange" },
            { label: "Agenda & Ekspor", desc: "Jadwal dan laporan", href: "/agenda", icon: "calendar", tone: "orange" },
          ]
        : [
            { label: "Pengguna", desc: "Kelola akun", href: "/users", icon: "users", tone: "blue" },
            { label: "Daftar Surat", desc: "Arsip surat", href: "/surat", icon: "file", tone: "green" },
            { label: "Disposisi", desc: "Pantau disposisi", href: "/disposisi", icon: "send", tone: "purple" },
            { label: "Pengaturan", desc: "Master data", href: "/master", icon: "calendar", tone: "orange" },
            { label: "Notifikasi", desc: "Pusat pemberitahuan", href: "/notifikasi", icon: "bell", tone: "teal" },
          ];

    return {
      primaryCta: user.role === "admin_arsip" ? "/surat" : "/users",
      stats,
      quickActions,
      activities,
      attentionText: `${open.count ?? 0} surat sedang berjalan`,
    };
  }

  return {
    primaryCta: "/aktivitas",
    stats: [
      { label: "Notifikasi Baru", value: unread, delta: unread ? "Belum dibaca" : "Tidak ada baru", icon: "bell" as const, tone: "teal" as const },
    ],
    quickActions: [
      { label: "Aktivitas", desc: "Tridarma", href: "/aktivitas", icon: "book" as const, tone: "green" as const },
      { label: "Notifikasi", desc: "Pemberitahuan", href: "/notifikasi", icon: "bell" as const, tone: "teal" as const },
    ],
    activities,
    attentionText: "Pantau notifikasi dan tugas Anda",
  };
}
