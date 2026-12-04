import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readStoredFile } from "@/lib/storage";
import { requireApiSessionUser } from "@/lib/api-auth";
import { canReadSuratBerkas } from "@/lib/surat-access";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";

export const instant = false;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireApiSessionUser();
  if (!user) {
    return new NextResponse("Silakan login ulang untuk membuka berkas.", { status: 401 });
  }

  try {
    assertRateLimit(`berkas:${user.id}:${await clientIp()}`, {
      limit: 60,
      windowMs: 10 * 60 * 1000,
      message: "Terlalu banyak unduhan berkas.",
    });
  } catch (err) {
    return new NextResponse(err instanceof Error ? err.message : "Terlalu banyak permintaan.", {
      status: 429,
    });
  }

  const { id } = await params;
  const admin = createAdminClient();
  const { data } = await admin
    .from("surat")
    .select("file_arsip_key, file_arsip_mime, perihal, deleted_at, assigned_wd_id, created_by")
    .eq("id", id)
    .maybeSingle();

  if (!data || data.deleted_at || !data.file_arsip_key) {
    return new NextResponse("Berkas surat tidak ditemukan.", { status: 404 });
  }

  if (!canReadSuratBerkas(user, data)) {
    return new NextResponse("Anda tidak berwenang membuka berkas ini.", { status: 403 });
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
  const ext = mime.includes("png")
    ? "png"
    : mime.includes("jpeg") || mime.includes("jpg")
      ? "jpg"
      : "pdf";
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
