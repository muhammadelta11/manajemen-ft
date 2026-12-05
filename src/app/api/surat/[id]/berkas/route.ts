import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readStoredFile } from "@/lib/storage";
import { requireApiSessionUser } from "@/lib/api-auth";
import { canReadSuratBerkas } from "@/lib/surat-access";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";
import { contentDisposition, fileNameFromPerihal } from "@/lib/utils";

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
  const url = new URL(req.url);
  const download = url.searchParams.get("unduh") === "1";
  /** final=1 → PDF bertanda (QR/TTD) bila ada; default tetap berkas arsip asli */
  const wantFinal = url.searchParams.get("final") === "1";

  const admin = createAdminClient();
  const { data } = await admin
    .from("surat")
    .select(
      "file_arsip_key, file_arsip_mime, perihal, deleted_at, assigned_wd_id, created_by, is_signed, signed_pdf_base64, signed_file_name, jenis_surat, status",
    )
    .eq("id", id)
    .maybeSingle();

  if (!data || data.deleted_at) {
    return new NextResponse("Berkas surat tidak ditemukan.", { status: 404 });
  }

  if (!canReadSuratBerkas(user, data)) {
    return new NextResponse("Anda tidak berwenang membuka berkas ini.", { status: 403 });
  }

  const useSigned =
    wantFinal &&
    Boolean(data.is_signed && data.signed_pdf_base64) &&
    (data.jenis_surat === "keluar" || ["terbit", "arsip", "selesai"].includes(String(data.status)));

  if (useSigned) {
    const buffer = Buffer.from(data.signed_pdf_base64 as string, "base64");
    const filename = fileNameFromPerihal(
      (data.signed_file_name as string | null)?.replace(/\.pdf$/i, "") || data.perihal,
    );
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition(filename, download ? "attachment" : "inline"),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Berkas-Versi": "bertanda",
      },
    });
  }

  if (!data.file_arsip_key) {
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
  const ext = mime.includes("png")
    ? "png"
    : mime.includes("jpeg") || mime.includes("jpg")
      ? "jpg"
      : "pdf";
  const safeName = fileNameFromPerihal(data.perihal, ext);

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": contentDisposition(safeName, download ? "attachment" : "inline"),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Berkas-Versi": "arsip",
    },
  });
}
