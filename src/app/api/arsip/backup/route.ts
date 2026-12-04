import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { canManageSurat } from "@/lib/rbac";
import { buildBackupZip } from "@/lib/backup-surat";

export const instant = false;
export const maxDuration = 60;

export async function GET(req: Request) {
  const user = await requireUser();
  if (!canManageSurat(user.role)) {
    return new NextResponse("Tidak diizinkan.", { status: 403 });
  }

  const url = new URL(req.url);
  const tahun = Number(url.searchParams.get("tahun"));
  const bulan = Number(url.searchParams.get("bulan"));
  if (!tahun || !bulan || bulan < 1 || bulan > 12 || tahun < 2000 || tahun > 2100) {
    return new NextResponse("Parameter tahun/bulan tidak valid.", { status: 400 });
  }

  try {
    const { filename, bytes, summary } = await buildBackupZip({ tahun, bulan });
    if (summary.total === 0) {
      return new NextResponse("Tidak ada surat pada bulan itu.", { status: 404 });
    }

    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Backup-Total": String(summary.total),
        "X-Backup-Berkas": String(summary.denganBerkas),
      },
    });
  } catch (err) {
    console.error("[backup]", err);
    return new NextResponse(
      err instanceof Error ? err.message : "Gagal membuat backup.",
      { status: 500 },
    );
  }
}
