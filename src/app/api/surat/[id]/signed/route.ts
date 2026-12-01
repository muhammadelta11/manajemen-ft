import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const admin = createAdminClient();
  const { data } = await admin
    .from("surat")
    .select("is_signed, signed_pdf_base64, signed_file_name, status")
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
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${data.signed_file_name ?? "pengesahan.pdf"}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
