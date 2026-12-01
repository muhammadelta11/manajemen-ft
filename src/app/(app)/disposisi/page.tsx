import Link from "next/link";
import { requireUser } from "@/lib/session";
import { isTU } from "@/lib/rbac";
import { formatDate } from "@/lib/utils";
import { statusLabel } from "@/lib/surat-flow";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import { createAdminClient } from "@/lib/supabase/admin";

export const instant = false;

const ACTIVE = [
  "menunggu_dekan",
  "di_wd",
  "kembali_tu",
  "draf",
  "verifikasi_wd",
  "revisi",
  "pengesahan_dekan",
  "terbit",
];

export default async function DisposisiPage() {
  const user = await requireUser();
  const admin = createAdminClient();

  const { data: tugas } = await admin
    .from("surat")
    .select("id, nomor_surat, kode_tracking, perihal, jenis_surat, tanggal_surat, status")
    .eq("current_holder_id", user.id)
    .in("status", ACTIVE)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(50);

  const pantau = isTU(user);
  const { data: pantauan } = pantau
    ? await admin
        .from("surat")
        .select(
          "id, nomor_surat, kode_tracking, perihal, jenis_surat, status, holder:current_holder_id(nama)",
        )
        .in("status", ACTIVE)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(40)
    : { data: [] };

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Persuratan"
        title="Disposisi & tindak lanjut"
        description="Surat yang menunggu tindakan Anda"
      />

      <section className="panel p-5">
        <h2 className="text-xl font-bold">Perlu tindakan Anda</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {(tugas ?? []).map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0"
            >
              <div>
                <p className="font-medium">{s.perihal}</p>
                <p className="text-[var(--muted)]">
                  <span className="font-mono text-xs">{s.kode_tracking ?? s.nomor_surat}</span> ·{" "}
                  {formatDate(s.tanggal_surat)} · <Badge>{statusLabel(s.status)}</Badge>
                </p>
              </div>
              <Link href={`/surat/${s.id}`} className="font-semibold text-[var(--brand-deep)]">
                Buka
              </Link>
            </li>
          ))}
          {(tugas ?? []).length === 0 ? (
            <li className="text-[var(--muted)]">Tidak ada tugas terbuka.</li>
          ) : null}
        </ul>
      </section>

      {pantau ? (
        <section className="panel p-5">
          <h2 className="text-xl font-bold">Pantauan alur surat</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {(pantauan ?? []).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0">
                <div>
                  <p className="font-medium">{s.perihal}</p>
                  <p className="text-[var(--muted)]">
                    <span className="font-mono text-xs">{s.kode_tracking ?? s.nomor_surat}</span> · di{" "}
                    {(s.holder as { nama?: string } | null)?.nama ?? "—"}
                  </p>
                </div>
                <Badge>{statusLabel(s.status)}</Badge>
              </li>
            ))}
            {(pantauan ?? []).length === 0 ? (
              <li className="text-[var(--muted)]">Belum ada surat berjalan.</li>
            ) : null}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
