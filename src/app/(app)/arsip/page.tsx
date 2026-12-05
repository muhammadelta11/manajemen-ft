import { requireUser } from "@/lib/session";
import { isDekan, isTU, isWakilDekan } from "@/lib/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { ArsipDesk, type ArsipDeskRow, type ArsipSisi } from "@/components/arsip-desk";

export const instant = false;

const MASUK_ARSIP = ["di_wd", "kembali_tu", "selesai", "arsip"] as const;
const KELUAR_ARSIP = ["terbit", "arsip"] as const;
/** WD: surat yang sudah lewat meja mereka (paraf / disposisi). */
const WD_MASUK = ["di_wd", "kembali_tu", "selesai", "arsip"] as const;
const WD_KELUAR = ["pengesahan_dekan", "terbit", "arsip"] as const;

const FIELDS =
  "id, nomor_surat, kode_tracking, perihal, tanggal_surat, status, asal_tujuan, jenis_surat, updated_at, is_signed, assigned_wd_id";

async function loadArsip(opts: {
  sisi: ArsipSisi;
  query?: string;
  statuses: readonly string[];
  assignedWdId?: string;
}) {
  const admin = createAdminClient();
  const { sisi, query, statuses, assignedWdId } = opts;

  function filtered(
    sisiFilter: ArsipSisi,
    statusList: readonly string[],
    selectCols: string,
    opts?: { count?: "exact"; head?: boolean },
  ) {
    let q = admin
      .from("surat")
      .select(selectCols, opts)
      .eq("jenis_surat", sisiFilter)
      .in("status", [...statusList])
      .is("deleted_at", null);
    if (assignedWdId) q = q.eq("assigned_wd_id", assignedWdId);
    return q;
  }

  let listQuery = filtered(sisi, statuses, FIELDS)
    .order("updated_at", { ascending: false })
    .limit(120);
  if (query) {
    listQuery = listQuery.or(
      `nomor_surat.ilike.%${query}%,perihal.ilike.%${query}%,asal_tujuan.ilike.%${query}%,kode_tracking.ilike.%${query}%`,
    );
  }

  const masukStatuses = assignedWdId ? WD_MASUK : MASUK_ARSIP;
  const keluarStatuses = assignedWdId ? WD_KELUAR : KELUAR_ARSIP;

  const [{ count: masukCount }, { count: keluarCount }, { data: list }] = await Promise.all([
    filtered("masuk", masukStatuses, "id", { count: "exact", head: true }),
    filtered("keluar", keluarStatuses, "id", { count: "exact", head: true }),
    listQuery,
  ]);

  return {
    counts: { masuk: masukCount ?? 0, keluar: keluarCount ?? 0 },
    rows: (list ?? []) as unknown as ArsipDeskRow[],
  };
}

export default async function ArsipPage({
  searchParams,
}: {
  searchParams: Promise<{ rak?: string; q?: string }>;
}) {
  const user = await requireUser();
  const { rak, q } = await searchParams;
  const query = q?.trim();
  const sisi: ArsipSisi = rak === "keluar" ? "keluar" : "masuk";

  if (isDekan(user)) {
    const statuses = sisi === "masuk" ? MASUK_ARSIP : KELUAR_ARSIP;
    const { counts, rows } = await loadArsip({ sisi, query, statuses });
    return (
      <ArsipDesk
        roleLabel="Dekan"
        subtitle="Surat yang sudah lewat meja Anda — tetap di menu arsip."
        sisi={sisi}
        query={query}
        counts={counts}
        rows={rows}
      />
    );
  }

  if (isWakilDekan(user)) {
    const statuses = sisi === "masuk" ? WD_MASUK : WD_KELUAR;
    const { counts, rows } = await loadArsip({
      sisi,
      query,
      statuses,
      assignedWdId: user.id,
    });
    return (
      <ArsipDesk
        roleLabel="Wakil Dekan"
        subtitle="Surat yang Anda disposisi atau paraf. Unduh PDF bertanda setelah Dekan TTD."
        sisi={sisi}
        query={query}
        counts={counts}
        rows={rows}
      />
    );
  }

  // TU / super_admin
  if (isTU(user)) {
    const statuses = sisi === "masuk" ? MASUK_ARSIP : KELUAR_ARSIP;
    const { counts, rows } = await loadArsip({ sisi, query, statuses });
    return (
      <ArsipDesk
        roleLabel="Tata Usaha"
        subtitle="Arsip ringkas. Surat keluar berstatus Terbit: unduh PDF bertanda, kirim ke tujuan, lalu arsipkan dari detail surat."
        sisi={sisi}
        query={query}
        counts={counts}
        rows={rows}
        showBackup
      />
    );
  }

  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-[var(--line)] bg-white p-6 text-sm text-[var(--muted)]">
      Menu arsip tidak tersedia untuk peran Anda.
    </div>
  );
}
