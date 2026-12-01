import Link from "next/link";
import { notFound } from "next/navigation";
import {
  disposisiDekanAction,
  tindakLanjutWdAction,
  finalisasiSuratMasukAction,
  ajukanVerifikasiAction,
  parafWdAction,
  kembalikanRevisiAction,
  sahkanDekanAction,
  terbitkanAction,
} from "@/app/actions/surat";
import { requireUser } from "@/lib/session";
import { isDekan, isTU, isWakilDekan } from "@/lib/rbac";
import { formatDate } from "@/lib/utils";
import { statusLabel, statusTone, type SuratStatus } from "@/lib/surat-flow";
import { getWakilDekan } from "@/lib/persuratan-roles";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SuratSignatureRow, SuratTrackingRow } from "@/lib/types";

export const instant = false;

const TONE_CLASS: Record<string, string> = {
  blue: "bg-blue-100 text-blue-900",
  amber: "bg-amber-100 text-amber-900",
  green: "bg-emerald-100 text-emerald-900",
  red: "bg-rose-100 text-rose-900",
  teal: "bg-teal-100 text-teal-900",
  gray: "bg-stone-200 text-stone-700",
};

export default async function SuratDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const admin = createAdminClient();

  const { data: surat } = await admin
    .from("surat")
    .select("*, kategori:kategori_surat_id(nama), creator:created_by(nama), wd:assigned_wd_id(nama)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!surat) notFound();

  const [{ data: tracking }, { data: signatures }] = await Promise.all([
    admin
      .from("surat_tracking")
      .select("*")
      .eq("surat_id", id)
      .order("created_at", { ascending: false }),
    admin
      .from("surat_signature")
      .select("*")
      .eq("surat_id", id)
      .order("signed_at", { ascending: true }),
  ]);

  const status = surat.status as SuratStatus;
  const isMasuk = surat.jenis_surat === "masuk";
  const wdAssigned = surat.assigned_wd_id === user.id;
  const wdList = await getWakilDekan();

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs uppercase tracking-wide text-stone-500">
            {isMasuk ? "Surat Masuk" : "Surat Keluar"}
          </span>
          {surat.kode_tracking ? (
            <span className="rounded-md bg-stone-900 px-2 py-0.5 font-mono text-xs text-white">
              {surat.kode_tracking}
            </span>
          ) : null}
        </div>
        <h1 className="mt-1 text-3xl font-bold">{surat.perihal}</h1>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge>{surat.nomor_surat}</Badge>
          <Badge className={TONE_CLASS[statusTone(status)]}>{statusLabel(status)}</Badge>
          {surat.is_signed ? (
            <Badge className="bg-emerald-100 text-emerald-900">Bertanda tangan digital</Badge>
          ) : null}
        </div>
      </div>

      <section className="grid gap-3 rounded-xl border border-stone-200 bg-white/80 p-5 text-sm sm:grid-cols-2">
        <Field label="Asal/tujuan" value={surat.asal_tujuan} />
        <Field label="Kategori" value={(surat.kategori as { nama?: string } | null)?.nama ?? "—"} />
        <Field label="Tanggal surat" value={formatDate(surat.tanggal_surat)} />
        <Field label="Tanggal terima/kirim" value={formatDate(surat.tanggal_terima_kirim)} />
        <Field label="Dicatat oleh" value={(surat.creator as { nama?: string } | null)?.nama ?? "—"} />
        <Field label="WD ditunjuk" value={(surat.wd as { nama?: string } | null)?.nama ?? "—"} />
        <div className="sm:col-span-2">
          <Field label="Ringkasan" value={surat.ringkasan ?? "—"} />
        </div>
      </section>

      {/* Dokumen bertanda tangan */}
      {surat.is_signed ? (
        <section className="rounded-xl border border-emerald-800/20 bg-emerald-50/60 p-5">
          <h2 className="text-lg font-bold text-emerald-900">Dokumen final</h2>
          <p className="mt-1 text-sm text-emerald-900/80">
            Lembar pengesahan digital dengan QR verifikasi & hash SHA-256.
          </p>
          <a
            href={`/api/surat/${surat.id}/signed`}
            className="mt-3 inline-flex h-10 items-center rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white"
          >
            Unduh PDF pengesahan
          </a>
        </section>
      ) : null}

      <ActionPanel
        status={status}
        isMasuk={isMasuk}
        suratId={surat.id}
        catatanRevisi={surat.catatan_revisi}
        user={user}
        wdAssigned={wdAssigned}
        wdList={wdList}
      />

      {/* Tanda tangan / paraf */}
      {(signatures as SuratSignatureRow[] | null)?.length ? (
        <section className="rounded-xl border border-stone-200 bg-white/80 p-5">
          <h2 className="text-xl font-bold">Tanda tangan & paraf</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {(signatures as SuratSignatureRow[]).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0">
                <div>
                  <p className="font-medium">
                    {s.penanda_nama}{" "}
                    <span className="font-normal text-stone-500">({s.penanda_jabatan})</span>
                  </p>
                  <p className="text-xs text-stone-500">
                    {s.tipe === "tanda_tangan" ? "Tanda tangan" : "Paraf"} ·{" "}
                    {formatDate(s.signed_at)}
                  </p>
                </div>
                <Link
                  href={`/verifikasi/${s.token}`}
                  target="_blank"
                  className="text-sm font-semibold text-teal-800 underline"
                >
                  Verifikasi
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Timeline pelacakan */}
      <section className="rounded-xl border border-stone-200 bg-white/80 p-5">
        <h2 className="text-xl font-bold">Riwayat & pelacakan</h2>
        <ol className="mt-4 space-y-4">
          {(tracking as SuratTrackingRow[] | null ?? []).map((t) => (
            <li key={t.id} className="relative pl-5">
              <span className="absolute left-0 top-1.5 h-2.5 w-2.5 rounded-full bg-teal-700" />
              <p className="font-medium">{t.judul}</p>
              {t.keterangan ? <p className="text-sm text-stone-600">{t.keterangan}</p> : null}
              <p className="mt-0.5 text-xs text-stone-400">
                {new Date(t.created_at).toLocaleString("id-ID")}
                {t.actor_nama ? ` · ${t.actor_nama}` : ""}
                {t.is_public ? "" : " · internal"}
              </p>
            </li>
          ))}
          {(tracking as SuratTrackingRow[] | null ?? []).length === 0 ? (
            <li className="text-sm text-stone-500">Belum ada aktivitas.</li>
          ) : null}
        </ol>
      </section>
    </div>
  );
}

function ActionPanel({
  status,
  isMasuk,
  suratId,
  catatanRevisi,
  user,
  wdAssigned,
  wdList,
}: {
  status: SuratStatus;
  isMasuk: boolean;
  suratId: string;
  catatanRevisi: string | null;
  user: Awaited<ReturnType<typeof requireUser>>;
  wdAssigned: boolean;
  wdList: { id: string; nama: string; jabatan_struktural: string | null }[];
}) {
  const dekan = isDekan(user);
  const wd = isWakilDekan(user);
  const tu = isTU(user);

  const panel = "rounded-xl border border-teal-800/20 bg-teal-50/50 p-5";
  const hidden = <input type="hidden" name="suratId" value={suratId} />;

  const wdSelect = (
    <div className="space-y-1.5">
      <Label htmlFor="wdUserId">Wakil Dekan</Label>
      <select
        id="wdUserId"
        name="wdUserId"
        required
        className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
      >
        <option value="">Pilih Wakil Dekan…</option>
        {wdList.map((w) => (
          <option key={w.id} value={w.id}>
            {w.nama}
          </option>
        ))}
      </select>
    </div>
  );

  // SURAT MASUK
  if (isMasuk && status === "menunggu_dekan" && dekan) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Disposisi ke Wakil Dekan</h2>
        <form action={disposisiDekanAction} className="mt-4 space-y-3">
          {hidden}
          {wdSelect}
          <div className="space-y-1.5">
            <Label htmlFor="batasWaktu">Batas waktu (opsional)</Label>
            <Input id="batasWaktu" name="batasWaktu" type="date" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="catatan">Catatan disposisi</Label>
            <Textarea id="catatan" name="catatan" required />
          </div>
          <SubmitButton pendingLabel="Mengirim…">Kirim disposisi</SubmitButton>
        </form>
      </section>
    );
  }

  if (isMasuk && status === "di_wd" && (wd ? wdAssigned : user.role === "super_admin")) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Tindak lanjut Wakil Dekan</h2>
        <form action={tindakLanjutWdAction} className="mt-4 space-y-3">
          {hidden}
          <div className="space-y-1.5">
            <Label htmlFor="catatan">Catatan tindak lanjut</Label>
            <Textarea id="catatan" name="catatan" required />
          </div>
          <SubmitButton pendingLabel="Menyimpan…">Selesaikan & kembalikan ke TU</SubmitButton>
        </form>
      </section>
    );
  }

  if (isMasuk && status === "kembali_tu" && tu) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Finalisasi surat</h2>
        <p className="mt-1 text-sm text-stone-600">Tandai selesai dan arsipkan permanen.</p>
        <form action={finalisasiSuratMasukAction} className="mt-3">
          {hidden}
          <SubmitButton pendingLabel="Memproses…">Finalisasi & arsipkan</SubmitButton>
        </form>
      </section>
    );
  }

  // SURAT KELUAR
  if (!isMasuk && (status === "draf" || status === "revisi") && tu) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Ajukan ke Wakil Dekan</h2>
        {status === "revisi" && catatanRevisi ? (
          <p className="mt-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
            Catatan revisi: {catatanRevisi}
          </p>
        ) : null}
        <form action={ajukanVerifikasiAction} className="mt-4 space-y-3">
          {hidden}
          {wdSelect}
          <SubmitButton pendingLabel="Mengirim…">Ajukan untuk paraf</SubmitButton>
        </form>
      </section>
    );
  }

  if (!isMasuk && status === "verifikasi_wd" && (wd ? wdAssigned : user.role === "super_admin")) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Verifikasi & paraf</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <form action={parafWdAction}>
            {hidden}
            <p className="mb-2 text-sm text-stone-600">Setujui dan teruskan ke Dekan.</p>
            <SubmitButton pendingLabel="Memaraf…">Paraf & teruskan ke Dekan</SubmitButton>
          </form>
          <form action={kembalikanRevisiAction} className="space-y-2">
            {hidden}
            <Label htmlFor="catatan">Kembalikan dengan catatan revisi</Label>
            <Textarea id="catatan" name="catatan" required />
            <SubmitButton variant="secondary" pendingLabel="Mengirim…">
              Kembalikan untuk revisi
            </SubmitButton>
          </form>
        </div>
      </section>
    );
  }

  if (!isMasuk && status === "pengesahan_dekan" && dekan) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Pengesahan & tanda tangan digital</h2>
        <p className="mt-1 text-sm text-stone-600">
          Menandatangani akan menghasilkan dokumen ber-QR dengan hash SHA-256 anti-palsu.
        </p>
        <form action={sahkanDekanAction} className="mt-3">
          {hidden}
          <SubmitButton pendingLabel="Menandatangani…">Sahkan & tanda tangani</SubmitButton>
        </form>
      </section>
    );
  }

  if (!isMasuk && status === "terbit" && tu) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Penerbitan & distribusi</h2>
        <p className="mt-1 text-sm text-stone-600">Dokumen telah disahkan. Terbitkan untuk arsip final.</p>
        <form action={terbitkanAction} className="mt-3">
          {hidden}
          <SubmitButton pendingLabel="Menerbitkan…">Terbitkan & arsipkan</SubmitButton>
        </form>
      </section>
    );
  }

  return null;
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</p>
      <p className="mt-0.5 text-stone-800">{value}</p>
    </div>
  );
}
