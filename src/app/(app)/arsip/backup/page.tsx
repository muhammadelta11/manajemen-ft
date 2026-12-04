import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { canManageSurat } from "@/lib/rbac";
import { BackupSuratPanel } from "@/components/backup-surat-panel";

export const instant = false;

export default async function ArsipBackupPage() {
  const user = await requireUser();
  if (!canManageSurat(user.role)) redirect("/arsip");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Tata Usaha</p>
          <h1 className="font-display text-3xl">Backup surat bulanan</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Unduh ZIP (indeks + PDF) ke drive lokal, lalu opsional lepas berkas dari Supabase agar kuota tidak
            penuh.
          </p>
        </div>
        <Link href="/arsip" className="text-sm font-semibold text-[var(--brand-deep)] underline">
          Kembali ke arsip
        </Link>
      </div>

      <BackupSuratPanel />
    </div>
  );
}
