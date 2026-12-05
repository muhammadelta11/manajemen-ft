import Link from "next/link";
import { requireUser } from "@/lib/session";
import { isWakilDekan } from "@/lib/rbac";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { PushEnableCard } from "@/components/push-enable";
import { PasskeyRegister } from "@/components/passkey-panel";
import { ParafPad } from "@/components/paraf-pad";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPasskeyReauth } from "@/lib/webauthn";

export const instant = false;

export default async function ProfilPage({
  searchParams,
}: {
  searchParams: Promise<{ butuh?: string; kembali?: string }>;
}) {
  const user = await requireUser();
  const { butuh, kembali } = await searchParams;
  const showPasskey = user.jabatan === "dekan" || user.role === "super_admin";
  const showParaf = isWakilDekan(user);
  const admin = createAdminClient();
  const [{ data: creds }, { data: me }] = await Promise.all([
    showPasskey
      ? admin
          .from("webauthn_credentials")
          .select("id, device_name, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
      : Promise.resolve({
          data: [] as { id: string; device_name: string | null; created_at: string | null }[],
        }),
    showParaf
      ? admin.from("users").select("paraf_mark").eq("id", user.id).maybeSingle()
      : Promise.resolve({ data: null as { paraf_mark: string | null } | null }),
  ]);

  const mintaParaf = butuh === "paraf" && showParaf;
  const kembaliKe = kembali?.startsWith("/") ? kembali : null;
  const passkeyUnlocked = showPasskey ? await hasPasskeyReauth(user.id) : false;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Akun"
        title="Pengaturan"
        description="Profil akun dan preferensi notifikasi"
      />

      {mintaParaf ? (
        <div className="max-w-xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p className="font-semibold">Perlu tanda paraf sebelum memaraf surat.</p>
          <p className="mt-1">Gambar coretan paraf di bawah, simpan, lalu kembali ke surat.</p>
          {kembaliKe ? (
            <Link href={kembaliKe} className="mt-2 inline-block font-semibold underline">
              Kembali ke surat
            </Link>
          ) : null}
        </div>
      ) : null}

      <section className="panel max-w-xl p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Nama</p>
        <p className="mt-1 text-lg font-semibold">{user.name}</p>
        <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
          Email
        </p>
        <p className="mt-1">{user.email}</p>
        <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
          Peran
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge>{user.role}</Badge>
          {user.isKaprodi ? (
            <Badge className="border-amber-200 bg-amber-50 text-amber-900">Kaprodi</Badge>
          ) : null}
        </div>
      </section>

      {showParaf ? (
        <section id="paraf" className="panel max-w-xl scroll-mt-24 p-6">
          <h2 className="text-lg font-semibold">Tanda paraf</h2>
          <div className="mt-3">
            <ParafPad initialPng={(me?.paraf_mark as string | null) ?? null} />
          </div>
          {kembaliKe && me?.paraf_mark ? (
            <Link
              href={kembaliKe}
              className="mt-4 inline-flex h-10 items-center rounded-lg bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white"
            >
              Selesai — kembali memaraf surat
            </Link>
          ) : null}
        </section>
      ) : null}

      {showPasskey ? (
        <section className="panel max-w-xl p-6">
          <h2 className="text-lg font-semibold">Passkey tanda tangan</h2>
          <div className="mt-3">
            <PasskeyRegister
              initiallyUnlocked={passkeyUnlocked}
              devices={(creds ?? []).map((c) => ({
                id: c.id as string,
                name: (c.device_name as string | null) ?? "Perangkat",
                createdAt: (c.created_at as string | null) ?? null,
              }))}
            />
          </div>
        </section>
      ) : null}

      <section id="push" className="panel max-w-xl scroll-mt-24 p-6">
        <h2 className="text-lg font-semibold">Notifikasi web push</h2>
        <div className="mt-3">
          <PushEnableCard />
        </div>
      </section>
    </div>
  );
}
