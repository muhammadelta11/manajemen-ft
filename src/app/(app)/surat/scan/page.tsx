import Link from "next/link";
import { requireUser } from "@/lib/session";
import { isTU } from "@/lib/rbac";
import { redirect } from "next/navigation";
import { ScanSuratForm } from "@/components/scan-surat-form";

export const instant = false;

export default async function ScanSuratPage() {
  const user = await requireUser();
  if (!isTU(user)) redirect("/surat");

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
        <h1 className="font-display text-3xl">Scan surat masuk</h1>
        <p className="text-sm text-[var(--muted)]">
          Jalur kertas: foto → PDF → sistem terbitkan kode (serahkan ke pengantar untuk /lacak) → sortir → kirim.
          Softfile dari pengirim lewat{" "}
          <Link href="/kirim" className="font-semibold text-[var(--brand-deep)] underline">
            /kirim
          </Link>{" "}
          (kode muncul langsung di layar mereka).
        </p>
      </div>
      <ScanSuratForm />
    </div>
  );
}
