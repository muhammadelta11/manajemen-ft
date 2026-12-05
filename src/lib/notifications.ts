import { createAdminClient } from "@/lib/supabase/admin";
import { sendWebPushToUser, sendWebPushToUsers } from "@/lib/push";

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
