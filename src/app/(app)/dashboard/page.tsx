import {
  ManajemenFTHome,
  type MftActivity,
  type MftQuickAction,
  type MftStat,
} from "@/components/ManajemenFTDashboard";
import { requireUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDekan, isWakilDekan, type SessionUser } from "@/lib/rbac";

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
      attentionHref={data.attentionHref}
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

  if (isDekan(user)) {
    const holderFilter = `current_holder_id.eq.${user.id},current_holder_id.is.null`;
    const [disposisi, pengesahan] = await Promise.all([
      admin
        .from("surat")
        .select("id", { count: "exact", head: true })
        .eq("status", "menunggu_dekan")
        .is("deleted_at", null)
        .or(holderFilter),
      admin
        .from("surat")
        .select("id", { count: "exact", head: true })
        .eq("status", "pengesahan_dekan")
        .is("deleted_at", null)
        .or(holderFilter),
    ]);

    const nDisposisi = disposisi.count ?? 0;
    const nPengesahan = pengesahan.count ?? 0;
    const nAksi = nDisposisi + nPengesahan;

    const stats: MftStat[] = [
      {
        label: "Perlu tindakan",
        value: nAksi,
        delta: nAksi ? "Menunggu Anda" : "Kosong",
        icon: "clipboard",
        tone: "orange",
        href: "/surat",
      },
      {
        label: "Disposisi masuk",
        value: nDisposisi,
        delta: "Surat masuk",
        icon: "send",
        tone: "purple",
        href: "/surat?kotak=disposisi",
      },
      {
        label: "Pengesahan keluar",
        value: nPengesahan,
        delta: "Siap TTD",
        icon: "check",
        tone: "green",
        href: "/surat?kotak=pengesahan",
      },
      {
        label: "Notifikasi",
        value: unread,
        delta: unread ? "Belum dibaca" : "Tidak ada baru",
        icon: "bell",
        tone: "teal",
        href: "/notifikasi",
      },
    ];

    const quickActions: MftQuickAction[] = [
      { label: "Meja surat", desc: "Disposisi & pengesahan", href: "/surat", icon: "file", tone: "blue" },
      {
        label: "Disposisi masuk",
        desc: "Teruskan ke WD",
        href: "/surat?kotak=disposisi",
        icon: "send",
        tone: "purple",
      },
      {
        label: "Pengesahan",
        desc: "Tanda tangan digital",
        href: "/surat?kotak=pengesahan",
        icon: "check",
        tone: "green",
      },
      { label: "Arsip", desc: "Masuk & keluar selesai", href: "/arsip", icon: "file", tone: "orange" },
      { label: "Profil & passkey", desc: "Siapkan TTD", href: "/profil", icon: "users", tone: "teal" },
    ];

    return {
      primaryCta: "/surat",
      stats,
      quickActions,
      activities,
      attentionText:
        nAksi > 0 ? `${nAksi} surat menunggu tindakan Anda` : "Tidak ada surat yang menunggu",
      attentionHref: "/surat",
    };
  }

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
            { label: "Sortir masuk", desc: "Dari /kirim atau hasil scan", href: "/surat?kotak=periksa", icon: "clipboard", tone: "orange" },
            { label: "Scan kertas", desc: "Foto → PDF → sortir", href: "/surat/scan", icon: "plus", tone: "blue" },
            { label: "Buat surat keluar", desc: "Word → PDF → unggah", href: "/surat/baru?jenis=keluar", icon: "send", tone: "purple" },
            { label: "Meja Surat", desc: "Semua kotak", href: "/surat", icon: "file", tone: "green" },
            { label: "Arsip Surat", desc: "Masuk dan keluar per rak", href: "/arsip", icon: "file", tone: "teal" },
            { label: "Backup bulanan", desc: "ZIP + lepas storage", href: "/arsip/backup", icon: "calendar", tone: "orange" },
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
      attentionHref: "/disposisi",
    };
  }

  if (isWakilDekan(user)) {
    const [paraf, disposisi] = await Promise.all([
      admin
        .from("surat")
        .select("id", { count: "exact", head: true })
        .eq("assigned_wd_id", user.id)
        .eq("status", "verifikasi_wd")
        .is("deleted_at", null),
      admin
        .from("surat")
        .select("id", { count: "exact", head: true })
        .eq("assigned_wd_id", user.id)
        .eq("status", "di_wd")
        .is("deleted_at", null),
    ]);
    const nParaf = paraf.count ?? 0;
    const nDisposisi = disposisi.count ?? 0;
    const nAksi = nParaf + nDisposisi;

    return {
      primaryCta: "/disposisi",
      stats: [
        {
          label: "Perlu tindakan",
          value: nAksi,
          delta: nAksi ? "Menunggu Anda" : "Kosong",
          icon: "clipboard" as const,
          tone: "orange" as const,
          href: "/disposisi",
        },
        {
          label: "Paraf keluar",
          value: nParaf,
          delta: "Siap diparaf",
          icon: "check" as const,
          tone: "green" as const,
          href: "/disposisi",
        },
        {
          label: "Disposisi masuk",
          value: nDisposisi,
          delta: "Tindak lanjut",
          icon: "send" as const,
          tone: "purple" as const,
          href: "/disposisi",
        },
        {
          label: "Notifikasi",
          value: unread,
          delta: unread ? "Belum dibaca" : "Tidak ada baru",
          icon: "bell" as const,
          tone: "teal" as const,
          href: "/notifikasi",
        },
      ],
      quickActions: [
        { label: "Tugas surat", desc: "Paraf & tindak lanjut", href: "/disposisi", icon: "clipboard" as const, tone: "orange" as const },
        { label: "Arsip", desc: "Yang sudah diproses", href: "/arsip", icon: "file" as const, tone: "blue" as const },
        { label: "Profil & paraf", desc: "Tanda paraf", href: "/profil", icon: "users" as const, tone: "teal" as const },
        { label: "Notifikasi", desc: "Kotak masuk", href: "/notifikasi", icon: "bell" as const, tone: "purple" as const },
      ],
      activities,
      attentionText: nAksi > 0 ? `${nAksi} surat menunggu Anda` : "Tidak ada surat yang menunggu",
      attentionHref: "/disposisi",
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
    attentionHref: "/notifikasi",
  };
}
