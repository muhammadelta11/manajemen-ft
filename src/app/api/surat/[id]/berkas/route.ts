import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readStoredFile } from "@/lib/storage";
import { decodeProfile, PROFILE_COOKIE } from "@/lib/profile-cookie";

export const instant = false;

/** Auth untuk API berkas — jangan redirect (iframe/PDF viewer akan pecah). */
async function requireApiUser() {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) return null;
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  const profile = await decodeProfile(jar.get(PROFILE_COOKIE)?.value);
  if (profile && profile.id === session.user.id) return profile;
  // Sesi ada tapi cookie profil hilang: tetap izinkan baca berkas (bukan form TTD).
  return { id: session.user.id };
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireApiUser();
  if (!user) {
    return new NextResponse("Silakan login ulang untuk membuka berkas.", { status: 401 });
  }

  const { id } = await params;
  const admin = createAdminClient();
  const { data } = await admin
    .from("surat")
    .select("file_arsip_key, file_arsip_mime, perihal, deleted_at")
    .eq("id", id)
    .maybeSingle();

  if (!data || data.deleted_at || !data.file_arsip_key) {
    return new NextResponse("Berkas surat tidak ditemukan.", { status: 404 });
  }

  let buffer: Buffer;
  try {
    buffer = await readStoredFile(data.file_arsip_key);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "unknown";
    console.error("[berkas]", data.file_arsip_key, detail);
    return new NextResponse(
      "Berkas surat tidak bisa dibaca. File mungkin belum tersimpan di storage — minta TU unggah ulang.",
      { status: 404 },
    );
  }

  const mime = data.file_arsip_mime || "application/octet-stream";
  const download = new URL(req.url).searchParams.get("unduh") === "1";
  const ext = mime.includes("png") ? "png" : mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : "pdf";
  const safeName = `${(data.perihal || "surat").replace(/[^\w\s.-]/g, "").slice(0, 60) || "surat"}.${ext}`;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
