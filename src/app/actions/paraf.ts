"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { isWakilDekan } from "@/lib/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { makeParafTransparent } from "@/lib/paraf-image";

/** Simpan coretan paraf Wakil Dekan (PNG base64, tanpa prefix data-URL). */
export async function saveParafMarkAction(pngBase64: string) {
  const user = await requireUser();
  if (!isWakilDekan(user)) throw new Error("Hanya Wakil Dekan yang memiliki tanda paraf.");

  let raw = pngBase64.replace(/^data:image\/png;base64,/, "").trim();
  if (!raw || raw.length < 80) throw new Error("Paraf masih kosong. Coret dulu di kotak.");
  if (raw.length > 180_000) throw new Error("Gambar paraf terlalu besar.");

  try {
    raw = await makeParafTransparent(raw);
  } catch {
    /* simpan apa adanya jika strip gagal */
  }

  const admin = createAdminClient();
  const { error } = await admin.from("users").update({ paraf_mark: raw }).eq("id", user.id);
  if (error) throw new Error(error.message);
  revalidatePath("/profil");
}
