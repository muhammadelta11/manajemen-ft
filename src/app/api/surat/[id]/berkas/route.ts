import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { readStoredFile } from "@/lib/storage";

export const instant = false;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await requireUser();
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
    },
  });
}
