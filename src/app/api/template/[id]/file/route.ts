import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { isTU } from "@/lib/rbac";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!isTU(user)) return new NextResponse("Tidak diizinkan.", { status: 403 });

  const { id } = await params;
  const admin = createAdminClient();
  const { data } = await admin
    .from("template_surat")
    .select("file_name, file_mime, file_base64")
    .eq("id", id)
    .maybeSingle();

  if (!data?.file_base64) return new NextResponse("Berkas templat tidak ada.", { status: 404 });

  const safeName = (data.file_name ?? "templat").replace(/["\r\n]/g, "");
  const buffer = Buffer.from(data.file_base64, "base64");
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": data.file_mime || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
