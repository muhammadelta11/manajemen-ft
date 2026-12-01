import { createAdminClient } from "@/lib/supabase/admin";

export type PimpinanRow = {
  id: string;
  nama: string;
  nidn_nip: string;
  jabatan_struktural: "dekan" | "wd1" | "wd2" | "wd3" | null;
};

/** Dekan aktif (penandatangan akhir). */
export async function getDekan(): Promise<PimpinanRow | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("users")
    .select("id, nama, nidn_nip, jabatan_struktural")
    .eq("role", "pimpinan")
    .eq("jabatan_struktural", "dekan")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();
  return (data as PimpinanRow | null) ?? null;
}

/** Daftar Wakil Dekan aktif (wd1/wd2/wd3). */
export async function getWakilDekan(): Promise<PimpinanRow[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("users")
    .select("id, nama, nidn_nip, jabatan_struktural")
    .eq("role", "pimpinan")
    .in("jabatan_struktural", ["wd1", "wd2", "wd3"])
    .eq("is_active", true)
    .order("jabatan_struktural", { ascending: true });
  return (data as PimpinanRow[] | null) ?? [];
}

export async function getUserBrief(id: string): Promise<PimpinanRow | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("users")
    .select("id, nama, nidn_nip, jabatan_struktural")
    .eq("id", id)
    .maybeSingle();
  return (data as PimpinanRow | null) ?? null;
}

export function jabatanLabel(j: string | null | undefined): string {
  switch (j) {
    case "dekan":
      return "Dekan";
    case "wd1":
      return "Wakil Dekan I";
    case "wd2":
      return "Wakil Dekan II";
    case "wd3":
      return "Wakil Dekan III";
    default:
      return "Pimpinan";
  }
}
