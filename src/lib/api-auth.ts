import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decodeProfile, PROFILE_COOKIE } from "@/lib/profile-cookie";
import type { SessionUser } from "@/lib/rbac";
import type { AppRole } from "@/lib/roles";
import type { UserRow } from "@/lib/types";

/** Auth untuk API berkas — jangan redirect (iframe/PDF viewer akan pecah). */
export async function requireApiSessionUser(): Promise<SessionUser | null> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) return null;

  const { cookies } = await import("next/headers");
  const jar = await cookies();
  const cached = await decodeProfile(jar.get(PROFILE_COOKIE)?.value);
  if (cached && cached.id === session.user.id) return cached;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("users")
    .select("id, nama, email, role, is_kaprodi, prodi_id, jabatan_struktural, is_active")
    .eq("id", session.user.id)
    .maybeSingle();
  const row = profile as UserRow | null;
  if (!row || !row.is_active) return null;

  return {
    id: row.id,
    name: row.nama,
    email: row.email,
    role: row.role as AppRole,
    isKaprodi: row.is_kaprodi,
    prodiId: row.prodi_id,
    jabatan: row.jabatan_struktural,
  };
}
