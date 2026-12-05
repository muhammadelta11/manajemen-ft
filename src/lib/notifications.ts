import { createAdminClient } from "@/lib/supabase/admin";
import { sendWebPushToUser, sendWebPushToUsers } from "@/lib/push";
import { STICKY_NOTIFICATION_TYPES, suratIdFromLinkPath } from "@/lib/task-notifications";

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
  const tipes = input.tipes ?? STICKY_NOTIFICATION_TYPES;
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
    .in("tipe", [...STICKY_NOTIFICATION_TYPES])
    .not("read_at", "is", null);
}
