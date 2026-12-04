import { requireUser } from "@/lib/session";
import { isTU } from "@/lib/rbac";
import { redirect } from "next/navigation";
import { ScanSuratForm } from "@/components/scan-surat-form";
import { createAdminClient } from "@/lib/supabase/admin";

export const instant = false;

export default async function ScanSuratPage() {
  const user = await requireUser();
  if (!isTU(user)) redirect("/surat");
  const admin = createAdminClient();
  const { data: templat } = await admin
    .from("template_surat")
    .select("id, nama")
    .eq("is_active", true)
    .order("nama", { ascending: true });

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
        <h1 className="font-display text-3xl">Scan surat kertas</h1>
        <p className="text-sm text-[var(--muted)]">
          Untuk surat yang masih berupa hardfile. Hasil foto dijadikan satu berkas PDF.
        </p>
      </div>
      <ScanSuratForm templat={templat ?? []} />
    </div>
  );
}
