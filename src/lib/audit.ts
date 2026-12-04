import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

/** Catat aksi sensitif: siapa, kapan, IP, user-agent. */
export async function writeAudit(input: {
  actorId: string;
  aksi: string;
  entitas: string;
  entitasId?: string | null;
  alasan?: string | null;
  detail?: Record<string, unknown>;
}) {
  try {
    const h = await headers();
    const ip =
      h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      h.get("x-real-ip") ||
      null;
    const userAgent = h.get("user-agent");
    const admin = createAdminClient();
    await admin.from("audit_logs").insert({
      actor_id: input.actorId,
      aksi: input.aksi,
      entitas: input.entitas,
      entitas_id: input.entitasId ?? null,
      alasan: input.alasan ?? null,
      ip,
      user_agent: userAgent,
      sesudah: input.detail ?? null,
    });
  } catch {
    /* audit tidak boleh menggagalkan aksi utama */
  }
}
