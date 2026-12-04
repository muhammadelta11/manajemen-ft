import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { contentDisposition, fileNameFromPerihal } from "@/lib/utils";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    assertRateLimit(`signed:${await clientIp()}`, {
      limit: 40,
      windowMs: 10 * 60 * 1000,
      message: "Terlalu banyak unduhan. Coba lagi nanti.",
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
    .select("is_signed, signed_pdf_base64, signed_file_name, perihal, status")
    .eq("id", id)
    .maybeSingle();

  if (!data?.is_signed || !data.signed_pdf_base64) {
    return new NextResponse("Dokumen bertanda tangan tidak ditemukan.", { status: 404 });
  }
  // Hanya dokumen yang sudah disahkan & diterbitkan yang boleh diunduh publik
  if (!["terbit", "arsip"].includes(data.status)) {
    return new NextResponse("Dokumen belum diterbitkan.", { status: 403 });
  }

  const buffer = Buffer.from(data.signed_pdf_base64, "base64");
  const stored = (data.signed_file_name ?? "").trim();
  const looksTechnical =
    !stored ||
    /^surat[-_]?bertanda/i.test(stored) ||
    /^pengesahan/i.test(stored) ||
    /^dokumen[-_]?asli/i.test(stored);
  const filename = looksTechnical ? fileNameFromPerihal(data.perihal) : fileNameFromPerihal(stored.replace(/\.pdf$/i, "") || data.perihal);

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(filename, "inline"),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
