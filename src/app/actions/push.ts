"use server";

import { requireUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getVapidPublicKey, pushConfigured, sendWebPushToUser } from "@/lib/push";

export async function getPushPublicKeyAction() {
  return {
    configured: pushConfigured(),
    publicKey: getVapidPublicKey(),
  };
}

export async function savePushSubscriptionAction(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
}) {
  const user = await requireUser();
  if (!input.endpoint || !input.p256dh || !input.auth) {
    return { error: "Subscription tidak lengkap." };
  }

  const admin = createAdminClient();
  const { error } = await admin.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      user_agent: input.userAgent?.slice(0, 500) ?? null,
    },
    { onConflict: "endpoint" },
  );

  if (error) return { error: error.message };
  return { ok: true as const };
}

export async function removePushSubscriptionAction(endpoint: string) {
  const user = await requireUser();
  const admin = createAdminClient();
  await admin.from("push_subscriptions").delete().eq("user_id", user.id).eq("endpoint", endpoint);
  return { ok: true as const };
}

/** Kirim push uji ke semua perangkat akun ini (HP + laptop). */
export async function sendTestPushAction() {
  const user = await requireUser();
  if (!pushConfigured()) {
    return { error: "VAPID belum dikonfigurasi di server." };
  }

  const admin = createAdminClient();
  const { count } = await admin
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);

  if (!count) {
    return {
      error:
        "Belum ada langganan push tersimpan. Di HP (PWA terpasang), tekan Aktifkan notifikasi lagi.",
    };
  }

  const result = await sendWebPushToUser(user.id, {
    title: "Uji notifikasi Manajemen FT",
    body: "Jika ini muncul di HP, push sudah berjalan.",
    url: "/notifikasi",
    tag: `mft-test-${Date.now()}`,
  });

  if (result.sent === 0) {
    return {
      error: `Gagal mengirim ke ${result.devices ?? 0} perangkat. Aktifkan ulang push di HP.`,
    };
  }

  return {
    ok: true as const,
    sent: result.sent,
    devices: result.devices,
  };
}
