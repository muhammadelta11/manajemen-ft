import { NextResponse } from "next/server";
import { definePDFJSModule, extractImages, getDocumentProxy } from "unpdf";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readStoredFile } from "@/lib/storage";

export const instant = false;

definePDFJSModule(() => import("unpdf/pdfjs"));

/**
 * Pratinjau satu halaman surat sebagai PNG (gambar tertanam di PDF kampus).
 * Tanpa pdfjs-dist / canvas — memakai unpdf extractImages agar OCR tetap aman.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) {
    return new NextResponse("Silakan login ulang.", { status: 401 });
  }

  const { id } = await params;
  const pageParam = Number(new URL(req.url).searchParams.get("page") ?? "0");

  const admin = createAdminClient();
  const { data } = await admin
    .from("surat")
    .select("file_arsip_key, file_arsip_mime, deleted_at")
    .eq("id", id)
    .maybeSingle();

  if (!data || data.deleted_at || !data.file_arsip_key) {
    return new NextResponse("Berkas tidak ditemukan.", { status: 404 });
  }

  let buffer: Buffer;
  try {
    buffer = await readStoredFile(data.file_arsip_key);
  } catch (err) {
    console.error("[halaman]", data.file_arsip_key, err);
    return new NextResponse("Berkas tidak bisa dibaca.", { status: 404 });
  }

  const mime = data.file_arsip_mime || "";
  if (mime.startsWith("image/")) {
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": mime,
        "Cache-Control": "private, max-age=60",
        "X-Page-Count": "1",
      },
    });
  }

  if (!mime.includes("pdf")) {
    return new NextResponse("Tipe berkas tidak didukung untuk pratinjau.", { status: 415 });
  }

  try {
    const bytes = new Uint8Array(buffer);
    const proxy = await getDocumentProxy(new Uint8Array(bytes));
    const pageCount = proxy.numPages || 1;
    const pageIndex =
      pageParam < 0
        ? pageCount - 1
        : Math.min(Math.max(0, Math.trunc(pageParam)), pageCount - 1);
    const pageNumber = pageIndex + 1;

    const embedded = await extractImages(new Uint8Array(bytes), pageNumber, { format: "png" });
    const largest = [...embedded].sort((a, b) => b.width * b.height - a.width * a.height)[0];

    if (largest && largest.width >= 200 && largest.height >= 200) {
      return new NextResponse(Buffer.from(largest.data), {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "private, max-age=60",
          "X-Page-Count": String(pageCount),
          "X-Page-Index": String(pageIndex),
        },
      });
    }

    // PDF berteks tanpa gambar besar — klien pakai iframe PDF
    return new NextResponse(null, {
      status: 204,
      headers: {
        "X-Page-Count": String(pageCount),
        "X-Preview-Mode": "pdf",
      },
    });
  } catch (err) {
    console.error("[halaman] pdf", err);
    return new NextResponse(null, {
      status: 204,
      headers: { "X-Preview-Mode": "pdf" },
    });
  }
}
