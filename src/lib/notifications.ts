import { createAdminClient } from "@/lib/supabase/admin";
import { sendWebPushToUser, sendWebPushToUsers } from "@/lib/push";
import {
  ACTION_CLEAR_NOTIFICATION_TYPES,
  STICKY_NOTIFICATION_TYPES,
  activeStatusesForNotificationType,
  suratIdFromLinkPath,
} from "@/lib/task-notifications";

export async function notifyUser(input: {
  userId: string;
  tipe: string;
  judul: string;
  pesan: string;
  linkPath?: string;
}) {
  const admin = createAdminClient();
  await admin.from("notifications").insert({
    user_id: input.userId,
    tipe: input.tipe,
    judul: input.judul,
    pesan: input.pesan,
    link_path: input.linkPath ?? null,
  });

  // Await agar push selesai sebelum serverless Vercel membekukan fungsi
  try {
    await sendWebPushToUser(input.userId, {
      title: input.judul,
      body: input.pesan,
      url: input.linkPath || "/notifikasi",
    });
  } catch {
    /* jangan gagalkan aksi utama */
  }
}

export async function notifyUsers(
  userIds: string[],
  input: { tipe: string; judul: string; pesan: string; linkPath?: string },
) {
  if (userIds.length === 0) return;
  const admin = createAdminClient();
  await admin.from("notifications").insert(
    userIds.map((userId) => ({
      user_id: userId,
      tipe: input.tipe,
      judul: input.judul,
      pesan: input.pesan,
      link_path: input.linkPath ?? null,
    })),
  );

  try {
    await sendWebPushToUsers(userIds, {
      title: input.judul,
      body: input.pesan,
      url: input.linkPath || "/notifikasi",
    });
  } catch {
    /* jangan gagalkan aksi utama */
  }
}

/** Tandai dibaca semua notifikasi biasa; penugasan sticky tetap belum dibaca. */
export async function markNonStickyNotificationsRead(userId: string) {
  const admin = createAdminClient();
  const { data: rows } = await admin
    .from("notifications")
    .select("id, tipe")
    .eq("user_id", userId)
    .is("read_at", null);

  const ids = (rows ?? [])
    .filter((r) => !(STICKY_NOTIFICATION_TYPES as readonly string[]).includes(String(r.tipe)))
    .map((r) => r.id as string);
  if (!ids.length) return;

  await admin
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .in("id", ids);
}

/**
 * Setelah WD paraf / Dekan TTD (atau aksi tugas lain), hapus notifikasi penugasan
 * untuk surat itu agar list tidak menumpuk.
 */
export async function resolveTaskNotifications(input: {
  userId: string;
  suratId: string;
  tipes?: readonly string[];
}) {
  const admin = createAdminClient();
  const tipes = input.tipes ?? ACTION_CLEAR_NOTIFICATION_TYPES;
  const link = `/surat/${input.suratId}`;

  const { data: rows } = await admin
    .from("notifications")
    .select("id, link_path, tipe")
    .eq("user_id", input.userId)
    .in("tipe", [...tipes]);

  const ids = (rows ?? [])
    .filter((row) => {
      const path = String(row.link_path ?? "");
      return path === link || path.startsWith(`${link}?`) || suratIdFromLinkPath(path) === input.suratId;
    })
    .map((row) => row.id as string);

  if (!ids.length) return;

  await admin.from("notifications").delete().in("id", ids);
}

/** Bersihkan sisa tugas sticky yang sudah selesai (read_at terisi) dari list. */
export async function purgeResolvedStickyNotifications(userId: string) {
  const admin = createAdminClient();
  await admin
    .from("notifications")
    .delete()
    .eq("user_id", userId)
    .in("tipe", [...ACTION_CLEAR_NOTIFICATION_TYPES])
    .not("read_at", "is", null);
}

/**
 * Hapus notifikasi tugas/konfirmasi yang suratnya sudah tidak menunggu aksi
 * (mis. masih unread padahal Dekan sudah TTD).
 */
export async function purgeStaleActionNotifications(userId: string) {
  const admin = createAdminClient();
  const { data: rows } = await admin
    .from("notifications")
    .select("id, tipe, link_path")
    .eq("user_id", userId)
    .in("tipe", [...ACTION_CLEAR_NOTIFICATION_TYPES])
    .limit(200);

  if (!rows?.length) return;

  const bySurat = new Map<string, { ids: string[]; tipes: Set<string> }>();
  const alwaysDrop: string[] = [];

  for (const row of rows) {
    const tipe = String(row.tipe);
    const active = activeStatusesForNotificationType(tipe);
    if (active && active.length === 0) {
      alwaysDrop.push(row.id as string);
      continue;
    }
    const suratId = suratIdFromLinkPath(row.link_path as string | null);
    if (!suratId) {
      alwaysDrop.push(row.id as string);
      continue;
    }
    const bucket = bySurat.get(suratId) ?? { ids: [], tipes: new Set<string>() };
    bucket.ids.push(row.id as string);
    bucket.tipes.add(tipe);
    bySurat.set(suratId, bucket);
  }

  const suratIds = [...bySurat.keys()];
  const statusById = new Map<string, string>();
  if (suratIds.length) {
    const { data: surats } = await admin.from("surat").select("id, status").in("id", suratIds);
    for (const s of surats ?? []) {
      statusById.set(s.id as string, String(s.status));
    }
  }

  const dropIds = [...alwaysDrop];
  for (const [suratId, bucket] of bySurat) {
    const status = statusById.get(suratId);
    // Surat hilang / sudah lewat status tugas → hapus notifnya
    if (!status) {
      dropIds.push(...bucket.ids);
      continue;
    }
    for (const rowId of bucket.ids) {
      const row = rows.find((r) => r.id === rowId);
      if (!row) continue;
      const active = activeStatusesForNotificationType(String(row.tipe));
      if (!active || !active.includes(status)) {
        dropIds.push(rowId);
      }
    }
  }

  const unique = [...new Set(dropIds)];
  if (!unique.length) return;
  await admin.from("notifications").delete().in("id", unique);
}
