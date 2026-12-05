import Link from "next/link";
import { notFound } from "next/navigation";
import {
  disposisiDekanAction,
  arsipkanDekanAction,
  tindakLanjutWdAction,
  finalisasiSuratMasukAction,
  ajukanVerifikasiAction,
  parafWdAction,
  kembalikanRevisiAction,
  sahkanDekanAction,
  terimaSuratAplikasiAction,
  sahkanSortirAction,
  unggahBerkasSuratAction,
  mintaBalasanLagiAction,
} from "@/app/actions/surat";
import { requireUser } from "@/lib/session";
import { isDekan, isTU, isWakilDekan } from "@/lib/rbac";
import { canViewSurat } from "@/lib/surat-access";
import { formatDate } from "@/lib/utils";
import { bolehSortir, statusLabel, statusTone, type SuratStatus } from "@/lib/surat-flow";
import { getWakilDekan } from "@/lib/persuratan-roles";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createAdminClient } from "@/lib/supabase/admin";
import { readSigningSession } from "@/lib/sign-session";
import { PasskeyUnlock } from "@/components/passkey-panel";
import { StampLayoutPanel, type OverlayMark } from "@/components/stamp-layout-panel";
import { BerkasPreview } from "@/components/berkas-preview";
import { ARAH_ARSIP, arahLabel } from "@/lib/arsip-rak";
import { usulkanSortir } from "@/lib/sortir-surat";
import { keperluanLabel, pemohonJenisLabel } from "@/lib/kirim-meta";
import { DEFAULT_PARAF_LAYOUT, parseQrLayout } from "@/lib/dokumen-integritas";
import type { SignPayload } from "@/lib/sign";
import { ResiKodePanel } from "@/components/resi-kode-panel";
import { DistribusiSuratPanel } from "@/components/distribusi-surat-panel";
import { KorespondensiThread, type ThreadItem } from "@/components/korespondensi-thread";
import type { SuratSignatureRow, SuratTrackingRow } from "@/lib/types";
import { headers } from "next/headers";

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
  if (!canViewSurat(user, surat)) notFound();

  const [
    { data: tracking },
    { data: signatures },
    { data: kategori },
    { data: templat },
    { data: disposisiRows },
    { data: balasanRows },
  ] = await Promise.all([
    admin.from("surat_tracking").select("*").eq("surat_id", id).order("created_at", { ascending: false }),
    admin.from("surat_signature").select("*").eq("surat_id", id).order("signed_at", { ascending: true }),
    admin.from("kategori_surat").select("id, nama, kode").eq("is_active", true).order("nama"),
    admin.from("template_surat").select("id, nama, kategori_surat_id, perihal_default").eq("is_active", true),
    admin
      .from("disposisi")
      .select(
        "id, catatan_disposisi, catatan_tindak_lanjut, tujuan_jabatan, status_tindak_lanjut, selesai_at, dari:dari_user_id(nama), tujuan:tujuan_user_id(nama)",
      )
      .eq("surat_id", id)
      .order("created_at", { ascending: false }),
    admin
      .from("surat")
      .select("id, nomor_surat, perihal, status, created_at")
      .eq("balasan_dari_id", id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
  ]);

  const status = surat.status as SuratStatus;
  const isMasuk = surat.jenis_surat === "masuk";
  const kategoriNama = (surat.kategori as { nama?: string } | null)?.nama ?? null;

  const ttdToken = ((signatures as SuratSignatureRow[] | null) ?? []).find(
    (s) => s.tipe === "tanda_tangan" && s.token,
  )?.token;
  let verifyUrl: string | null = null;
  if (ttdToken) {
    const env = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
    if (env) {
      verifyUrl = `${env}/verifikasi/${ttdToken}`;
    } else {
      const h = await headers();
      const host = h.get("x-forwarded-host") || h.get("host");
      const proto = h.get("x-forwarded-proto") || (host?.includes("localhost") ? "http" : "https");
      verifyUrl = host ? `${proto}://${host}/verifikasi/${ttdToken}` : `/verifikasi/${ttdToken}`;
    }
  }
  const usulan = usulkanSortir({
    perihal: surat.perihal,
    ringkasan: `${surat.ringkasan ?? ""} ${surat.ditujukan_ke ?? ""}`,
    asal: surat.asal_tujuan,
    arahUsulan: surat.arah_arsip,
    keperluan: surat.keperluan,
    kategori: kategori ?? [],
    templat: templat ?? [],
  });
  const belumDisahkan = isMasuk && (status === "menunggu_tu" || !surat.kategori_surat_id);
  const bisaSortir = isMasuk && bolehSortir(status);
  const wdAssigned = surat.assigned_wd_id === user.id;
  const wdList = await getWakilDekan();
  const signing = await readSigningSession();
  const { count: passkeyCount } = await admin
    .from("webauthn_credentials")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);

  let profilSaya: {
    paraf_mark: string | null;
    ttd_qr_layout?: unknown;
    paraf_layout?: unknown;
  } | null = null;
  {
    const full = await admin
      .from("users")
      .select("paraf_mark, ttd_qr_layout, paraf_layout")
      .eq("id", user.id)
      .maybeSingle();
    if (full.error && /ttd_qr_layout|paraf_layout|schema cache/i.test(full.error.message)) {
      const fallback = await admin.from("users").select("paraf_mark").eq("id", user.id).maybeSingle();
      profilSaya = { paraf_mark: (fallback.data?.paraf_mark as string | null) ?? null };
    } else {
      profilSaya =
        (full.data as {
          paraf_mark: string | null;
          ttd_qr_layout?: unknown;
          paraf_layout?: unknown;
        } | null) ?? null;
    }
  }
  const hasParafMark = Boolean(profilSaya?.paraf_mark);
  const qrLayoutAwal = parseQrLayout(profilSaya?.ttd_qr_layout ?? surat.qr_layout);
  const parafLayoutAwal = parseQrLayout(profilSaya?.paraf_layout ?? DEFAULT_PARAF_LAYOUT);
  const parafOverlays: OverlayMark[] = ((signatures as SuratSignatureRow[] | null) ?? [])
    .filter((s) => s.tipe === "paraf" && s.paraf_image)
    .map((s) => ({
      id: s.id,
      label: s.penanda_jabatan || "Paraf",
      kind: "paraf" as const,
      imagePng: s.paraf_image,
      layout: parseQrLayout((s.payload as SignPayload | null)?.stamp_layout ?? DEFAULT_PARAF_LAYOUT),
    }));

  const disposisiTerakhir = (disposisiRows ?? [])[0] as
    | {
        catatan_disposisi: string | null;
        catatan_tindak_lanjut: string | null;
        tujuan_jabatan: string | null;
        dari: { nama?: string } | { nama?: string }[] | null;
        tujuan: { nama?: string } | { nama?: string }[] | null;
      }
    | undefined;
  const namaRel = (rel: { nama?: string } | { nama?: string }[] | null | undefined) =>
    !rel ? null : Array.isArray(rel) ? (rel[0]?.nama ?? null) : (rel.nama ?? null);
  const instruksiDekan = disposisiTerakhir?.catatan_disposisi?.trim() || null;
  const instruksiWd = disposisiTerakhir?.catatan_tindak_lanjut?.trim() || null;
  const balasanList = balasanRows ?? [];
  const mintaBalasanAt = (surat as { minta_balasan_at?: string | null }).minta_balasan_at ?? null;
  const sudahAdaBalasanUntukInstruksi = Boolean(
    mintaBalasanAt &&
      balasanList.some((b) => new Date(b.created_at as string).getTime() >= new Date(mintaBalasanAt).getTime()),
  );
  const bolehBuatBalasan = Boolean(mintaBalasanAt) && !sudahAdaBalasanUntukInstruksi && Boolean(instruksiWd);

  const threadItems: ThreadItem[] = [];
  const balasanDariId = (surat as { balasan_dari_id?: string | null }).balasan_dari_id ?? null;
  let kontakPengirimBalasan: string | null = null;
  let namaPengirimBalasan: string | null = null;

  if (isMasuk) {
    threadItems.push({
      id: surat.id,
      jenis: "masuk",
      nomor: surat.nomor_surat,
      perihal: surat.perihal,
      status: surat.status,
      current: true,
    });
    for (const b of balasanList) {
      threadItems.push({
        id: b.id,
        jenis: "keluar",
        nomor: b.nomor_surat,
        perihal: b.perihal,
        status: b.status,
      });
    }
  } else if (balasanDariId) {
    const { data: induk } = await admin
      .from("surat")
      .select("id, nomor_surat, perihal, status, pemohon_kontak, pemohon_nama")
      .eq("id", balasanDariId)
      .maybeSingle();
    if (induk) {
      threadItems.push({
        id: induk.id,
        jenis: "masuk",
        nomor: induk.nomor_surat,
        perihal: induk.perihal,
        status: induk.status,
      });
      kontakPengirimBalasan = (induk.pemohon_kontak as string | null) ?? null;
      namaPengirimBalasan = (induk.pemohon_nama as string | null) ?? null;
    }
    threadItems.push({
      id: surat.id,
      jenis: "keluar",
      nomor: surat.nomor_surat,
      perihal: surat.perihal,
      status: surat.status,
      current: true,
    });
  }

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
          {isMasuk && Boolean((surat as { mengharapkan_balasan?: boolean | null }).mengharapkan_balasan) ? (
            <Badge className="bg-amber-100 text-amber-950">Mengharapkan surat balasan</Badge>
          ) : null}
        </div>
      </div>

      {isMasuk && Boolean((surat as { mengharapkan_balasan?: boolean | null }).mengharapkan_balasan) ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p className="font-semibold">Pengirim mengharapkan surat balasan resmi</p>
          <p className="mt-1 text-[13px] leading-snug text-amber-900/90">
            Contoh: izin magang, surat keterangan, atau pengajuan yang butuh jawaban tertulis. Setelah
            disposisi pimpinan, TU membuat surat keluar balasan lalu mengirimkannya ke pemohon.
          </p>
        </div>
      ) : null}

      {isTU(user) && isMasuk && surat.kode_tracking && surat.kanal === "hardcopy" ? (
        <ResiKodePanel
          kode={surat.kode_tracking}
          nomorSurat={surat.nomor_surat}
          perihal={surat.perihal}
          compact
        />
      ) : null}

      <KorespondensiThread items={threadItems} />

      <section className="grid gap-3 rounded-xl border border-stone-200 bg-white/80 p-5 text-sm sm:grid-cols-2">
        <Field label="Asal/tujuan" value={surat.asal_tujuan} />
        <Field
          label="Bentuk berkas"
          value={
            surat.kanal === "hardcopy"
              ? "Kertas, dipindai"
              : surat.kanal === "aplikasi"
                ? "Softfile dari aplikasi"
                : "Softfile"
          }
        />
        {surat.kanal === "aplikasi" ? (
          <>
            <Field label="Pengirim" value={surat.pemohon_nama ?? "—"} />
            <Field label="Asal pengirim" value={pemohonJenisLabel(surat.pemohon_jenis)} />
            <Field
              label="Identitas"
              value={
                surat.pemohon_identitas
                  ? `${surat.pemohon_identitas}${surat.pemohon_prodi ? ` · ${surat.pemohon_prodi}` : ""}`
                  : "—"
              }
            />
            <Field label="Keperluan" value={keperluanLabel(surat.keperluan)} />
            <Field
              label="Surat balasan"
              value={
                Boolean((surat as { mengharapkan_balasan?: boolean | null }).mengharapkan_balasan)
                  ? "Ya — pengirim mengharapkan surat balasan"
                  : "Tidak diminta pengirim"
              }
            />
            <Field label="Ditujukan ke" value={surat.ditujukan_ke || arahLabel(surat.arah_arsip)} />
          </>
        ) : null}
        <Field label="Kategori" value={kategoriNama ?? (isMasuk ? "Belum disahkan TU" : "—")} />
        <Field label="Tanggal surat" value={formatDate(surat.tanggal_surat)} />
        <Field label="Tanggal terima/kirim" value={formatDate(surat.tanggal_terima_kirim)} />
        <Field label="Dicatat oleh" value={(surat.creator as { nama?: string } | null)?.nama ?? "—"} />
        <Field label="WD ditunjuk" value={(surat.wd as { nama?: string } | null)?.nama ?? "—"} />
        <div className="sm:col-span-2">
          <Field label="Ringkasan" value={surat.ringkasan ?? "—"} />
        </div>
      </section>

      {surat.file_arsip_key ? (
        <section className="rounded-xl border border-stone-200 bg-white/80 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Berkas surat</h2>
              <p className="mt-1 text-sm text-stone-600">
                {isTU(user) && bisaSortir
                  ? "Buka dan baca berkas ini dulu sebelum menyahkan sortir atau mengirim ke tujuan."
                  : "Isi berkas yang dilampirkan pengirim atau hasil scan."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={`/api/surat/${surat.id}/berkas`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center rounded-lg bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white"
              >
                Buka berkas
              </a>
              <a
                href={`/api/surat/${surat.id}/berkas?unduh=1`}
                className="inline-flex h-10 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold"
              >
                Unduh
              </a>
            </div>
          </div>
          <div className="mt-4 overflow-hidden rounded-xl border border-stone-200 bg-stone-50">
            <BerkasPreview suratId={surat.id} mime={surat.file_arsip_mime} />
          </div>
        </section>
      ) : (
        <section className="rounded-xl border border-dashed border-amber-300 bg-amber-50/80 p-5">
          <h2 className="text-lg font-semibold text-amber-950">Belum ada berkas terlampir</h2>
          <p className="mt-1 text-sm text-amber-900">
            Surat tidak bisa diteruskan/diajukan tanpa berkas. Unggah PDF dulu.
          </p>
          {isTU(user) && !surat.is_signed ? (
            <form action={unggahBerkasSuratAction} className="mt-4 flex flex-wrap items-end gap-3">
              <input type="hidden" name="suratId" value={surat.id} />
              <div className="min-w-[220px] flex-1 space-y-1.5">
                <Label htmlFor="fileLampiran">Berkas PDF/JPG/PNG</Label>
                <Input id="fileLampiran" name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/*" />
              </div>
              <SubmitButton pendingLabel="Mengunggah…">Lampirkan berkas</SubmitButton>
            </form>
          ) : null}
        </section>
      )}

      {isTU(user) && isMasuk && bisaSortir ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-5">
          <h2 className="text-lg font-semibold">1. Sortir surat</h2>
          <p className="mt-1 text-sm text-amber-950">{usulan.alasan}</p>
          {Boolean((surat as { mengharapkan_balasan?: boolean | null }).mengharapkan_balasan) ? (
            <p className="mt-2 rounded-lg border border-amber-300 bg-white/80 px-3 py-2 text-sm font-medium text-amber-950">
              Catatan untuk TU: pengirim menandai surat ini <strong>perlu surat balasan</strong> (mis.
              izin magang). Setelah pejabat memutuskan, siapkan surat keluar balasan.
            </p>
          ) : null}
          <p className="mt-2 text-sm text-stone-700">
            Usulan: {usulan.jenis}
            {usulan.arah ? ` · ${arahLabel(usulan.arah)}` : " · tujuan belum terbaca"}
            {status === "valid_tu" && kategoriNama
              ? ` · tersimpan: ${kategoriNama} · ${arahLabel(surat.arah_arsip)} (bisa diperbarui sebelum dikirim)`
              : " · belum disahkan"}
          </p>
          <form action={sahkanSortirAction} className="mt-4 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="suratId" value={surat.id} />
            <div className="space-y-1.5">
              <Label htmlFor="kategoriSuratId">Kategori</Label>
              <select
                id="kategoriSuratId"
                name="kategoriSuratId"
                required
                defaultValue={surat.kategori_surat_id ?? usulan.kategoriId ?? ""}
                className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="">Pilih kategori</option>
                {(kategori ?? []).map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.nama}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="arahArsip">Ditujukan ke</Label>
              <select
                id="arahArsip"
                name="arahArsip"
                required
                defaultValue={belumDisahkan ? (usulan.arah ?? "") : (surat.arah_arsip ?? usulan.arah ?? "")}
                className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="">Pilih tujuan</option>
                {ARAH_ARSIP.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <SubmitButton pendingLabel="Menyimpan sortir…">
                {status === "valid_tu" ? "Perbarui sortir" : "Sahkan sortir (surat valid)"}
              </SubmitButton>
            </div>
          </form>
        </section>
      ) : null}

      {isTU(user) && isMasuk && !bisaSortir ? (
        <section className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
          Sortir terkunci. Surat sudah dikirim ke tujuan — ubah tujuan lewat disposisi pejabat, bukan sortir ulang.
        </section>
      ) : null}

      {isMasuk && (instruksiDekan || instruksiWd) ? (
        <section className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-5">
          <h2 className="text-lg font-semibold text-indigo-950">Instruksi pejabat (internal)</h2>
          <p className="mt-1 text-sm text-indigo-900/80">
            Catatan ini untuk TU/WD — tidak tampil di halaman lacak pengirim.
          </p>
          <div className="mt-4 space-y-3">
            {instruksiDekan ? (
              <div className="rounded-xl border border-indigo-100 bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-indigo-700">
                  Catatan disposisi Dekan → {disposisiTerakhir?.tujuan_jabatan ?? "WD"}
                  {namaRel(disposisiTerakhir?.dari) ? ` · ${namaRel(disposisiTerakhir?.dari)}` : ""}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-stone-800">{instruksiDekan}</p>
              </div>
            ) : null}
            {instruksiWd ? (
              <div className="rounded-xl border border-teal-200 bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-teal-800">
                  Instruksi Wakil Dekan untuk TU
                  {namaRel(disposisiTerakhir?.tujuan) ? ` · ${namaRel(disposisiTerakhir?.tujuan)}` : ""}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-stone-800">{instruksiWd}</p>
              </div>
            ) : (
              <p className="text-sm text-indigo-900/70">Belum ada instruksi tindak lanjut dari WD.</p>
            )}
          </div>
          {balasanList.length > 0 ? (
            <div className="mt-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-indigo-700">
                Surat keluar balasan
              </p>
              {balasanList.map((b) => (
                <Link
                  key={b.id}
                  href={`/surat/${b.id}`}
                  className="block rounded-lg border border-indigo-100 bg-white px-3 py-2 text-sm font-medium text-[var(--brand-deep)] hover:border-[var(--brand)]"
                >
                  {b.nomor_surat} — {b.perihal}
                  <span className="ml-2 text-xs font-normal text-stone-500">{statusLabel(b.status)}</span>
                </Link>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Dokumen bertanda — distribusi praktis untuk TU saat terbit */}
      {surat.is_signed && status === "terbit" && isTU(user) ? (
        <DistribusiSuratPanel
          suratId={surat.id}
          nomor={surat.nomor_surat}
          perihal={surat.perihal}
          tujuan={surat.asal_tujuan ?? ""}
          verifyUrl={verifyUrl}
          isBalasan={Boolean(balasanDariId)}
          kontakPengirim={kontakPengirimBalasan}
          namaPengirim={namaPengirimBalasan}
        />
      ) : surat.is_signed ? (
        <section className="rounded-xl border border-emerald-800/20 bg-emerald-50/60 p-5">
          <h2 className="text-lg font-bold text-emerald-900">Dokumen final</h2>
          <p className="mt-1 text-sm text-emerald-900/80">
            PDF surat asli dengan paraf &amp; QR di halaman yang sama (tanpa lembar tambahan).
          </p>
          <a
            href={`/api/surat/${surat.id}/signed`}
            className="mt-3 inline-flex h-10 items-center rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white"
          >
            Unduh PDF bertanda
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
        hasPasskey={(passkeyCount ?? 0) > 0}
        passkeyExpires={signing?.uid === user.id ? signing.exp : null}
        arahArsip={surat.arah_arsip ?? null}
        sortirSah={status === "valid_tu"}
        instruksiWd={instruksiWd}
        sudahAdaBalasan={balasanList.length > 0}
        bolehBuatBalasan={bolehBuatBalasan}
        balasanTerakhirId={balasanList[0]?.id ?? null}
        hasParafMark={hasParafMark}
        qrLayoutAwal={qrLayoutAwal}
        parafLayoutAwal={parafLayoutAwal}
        parafMarkPng={profilSaya?.paraf_mark ?? null}
        parafOverlays={parafOverlays}
        punyaBerkas={Boolean(surat.file_arsip_key)}
        berkasMime={surat.file_arsip_mime ?? null}
      />

      {/* Tanda tangan / paraf */}
      {(signatures as SuratSignatureRow[] | null)?.length ? (
        <section className="rounded-xl border border-stone-200 bg-white/80 p-5">
          <h2 className="text-xl font-bold">Tanda tangan & paraf</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {(signatures as SuratSignatureRow[]).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0">
                <div className="flex items-center gap-3">
                  {s.tipe === "paraf" && s.paraf_image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      alt={`Paraf ${s.penanda_nama}`}
                      src={`data:image/png;base64,${s.paraf_image}`}
                      className="h-12 w-28 rounded border border-stone-200 bg-white object-contain"
                    />
                  ) : null}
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
                </div>
                {s.tipe === "tanda_tangan" ? (
                  <Link
                    href={`/verifikasi/${s.token}`}
                    target="_blank"
                    className="text-sm font-semibold text-teal-800 underline"
                  >
                    Verifikasi
                  </Link>
                ) : (
                  <span className="text-xs text-stone-500">Internal</span>
                )}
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
  hasPasskey,
  passkeyExpires,
  arahArsip,
  sortirSah,
  instruksiWd,
  sudahAdaBalasan,
  bolehBuatBalasan,
  balasanTerakhirId,
  hasParafMark,
  qrLayoutAwal,
  parafLayoutAwal,
  parafMarkPng,
  parafOverlays,
  punyaBerkas,
  berkasMime,
}: {
  status: SuratStatus;
  isMasuk: boolean;
  suratId: string;
  catatanRevisi: string | null;
  user: Awaited<ReturnType<typeof requireUser>>;
  wdAssigned: boolean;
  wdList: { id: string; nama: string; jabatan_struktural: string | null }[];
  hasPasskey: boolean;
  passkeyExpires: number | null;
  arahArsip: string | null;
  sortirSah: boolean;
  instruksiWd: string | null;
  sudahAdaBalasan: boolean;
  bolehBuatBalasan: boolean;
  balasanTerakhirId: string | null;
  hasParafMark: boolean;
  qrLayoutAwal: ReturnType<typeof parseQrLayout>;
  parafLayoutAwal: ReturnType<typeof parseQrLayout>;
  parafMarkPng: string | null;
  parafOverlays: OverlayMark[];
  punyaBerkas: boolean;
  berkasMime: string | null;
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

  // SURAT MASUK — tahap TU sebelum kirim
  if (isMasuk && (status === "menunggu_tu" || status === "valid_tu") && tu) {
    const tujuan = arahLabel(arahArsip);
    const kePimpinan = arahArsip === "dekan" || arahArsip === "wd1" || arahArsip === "wd2" || arahArsip === "wd3";
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">2. Kirim ke tujuan</h2>
        <p className="mt-1 text-sm text-stone-600">
          {!punyaBerkas
            ? "Lampirkan berkas dulu. Tanpa berkas surat tidak bisa dikirim."
            : sortirSah
              ? kePimpinan
                ? `Status sekarang: Sortir disahkan. Kirim ke ${tujuan} agar status berubah menjadi Diteruskan ke ${tujuan}.`
                : `Status sekarang: Sortir disahkan. Simpan untuk ${tujuan} (tidak diteruskan ke Dekan).`
              : "Langkah 1 dulu: baca berkas, lalu Sahkan sortir. Setelah status jadi Sortir disahkan, baru bisa dikirim."}
        </p>
        {sortirSah && punyaBerkas ? (
          <form action={terimaSuratAplikasiAction} className="mt-3">
            {hidden}
            <SubmitButton pendingLabel="Mengirim…">
              {kePimpinan ? `Kirim ke ${tujuan}` : `Simpan untuk ${tujuan}`}
            </SubmitButton>
          </form>
        ) : null}
      </section>
    );
  }

  if (isMasuk && status === "menunggu_dekan" && dekan) {
    return (
      <section className={`${panel} space-y-5`}>
        <div>
          <h2 className="text-xl font-bold">Disposisi ke Wakil Dekan</h2>
          <p className="mt-1 text-sm text-stone-600">
            Pilih WD untuk tindak lanjut / buat balasan, atau arsipkan jika hanya untuk diketahui.
          </p>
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
        </div>
        <div className="border-t border-stone-200 pt-4">
          <h3 className="font-semibold text-stone-900">Untuk diketahui / arsipkan</h3>
          <p className="mt-1 text-sm text-stone-600">
            Tanpa disposisi WD dan tanpa surat balasan. Status langsung selesai.
          </p>
          <form action={arsipkanDekanAction} className="mt-3 space-y-3">
            {hidden}
            <div className="space-y-1.5">
              <Label htmlFor="catatanArsip">Catatan (opsional)</Label>
              <Textarea
                id="catatanArsip"
                name="catatan"
                placeholder="Untuk diketahui — tidak perlu balasan."
              />
            </div>
            <SubmitButton variant="secondary" pendingLabel="Mengarsipkan…">
              Arsipkan tanpa disposisi
            </SubmitButton>
          </form>
        </div>
      </section>
    );
  }

  if (isMasuk && status === "di_wd" && (wd ? wdAssigned : user.role === "super_admin")) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Tindak lanjut Wakil Dekan</h2>
        <p className="mt-1 text-sm text-stone-600">
          Pilih apakah TU harus membuat balasan, atau cukup mengarsipkan. Catatan tampil di meja TU,
          tidak ke pengirim.
        </p>
        <form action={tindakLanjutWdAction} className="mt-4 space-y-3">
          {hidden}
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-stone-800">Instruksi</legend>
            <label className="flex items-start gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm">
              <input type="radio" name="aksiWd" value="balasan" defaultChecked className="mt-1" />
              <span>
                <strong>Buat balasan</strong>
                <span className="block text-stone-600">TU membuat surat keluar terkait surat ini.</span>
              </span>
            </label>
            <label className="flex items-start gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm">
              <input type="radio" name="aksiWd" value="arsip" className="mt-1" />
              <span>
                <strong>Arsip saja</strong>
                <span className="block text-stone-600">Tidak perlu surat keluar; TU finalisasi arsip.</span>
              </span>
            </label>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="catatan">Catatan untuk TU</Label>
            <Textarea
              id="catatan"
              name="catatan"
              required
              placeholder="Contoh: Buatkan surat keluar balasan kepada pemohon…"
            />
          </div>
          <SubmitButton pendingLabel="Menyimpan…">Selesaikan & kembalikan ke TU</SubmitButton>
        </form>
      </section>
    );
  }

  if (isMasuk && status === "kembali_tu" && tu) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Tindak lanjut TU</h2>
        <p className="mt-1 text-sm text-stone-600">
          Ikuti instruksi WD. Surat keluar balasan hanya bisa dibuat sekali per permintaan WD.
        </p>
        {instruksiWd ? (
          <blockquote className="mt-3 rounded-lg border border-teal-200 bg-white p-3 text-sm text-stone-800">
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-teal-800">
              Instruksi WD
            </span>
            <p className="mt-1 whitespace-pre-wrap">{instruksiWd}</p>
          </blockquote>
        ) : (
          <p className="mt-3 text-sm text-amber-800">Belum ada teks instruksi WD — cek riwayat internal.</p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          {bolehBuatBalasan ? (
            <Link
              href={`/surat/baru?balasanDari=${suratId}`}
              className="inline-flex h-10 items-center rounded-lg bg-[var(--brand-deep)] px-4 text-sm font-semibold text-white"
            >
              Buat surat keluar balasan
            </Link>
          ) : sudahAdaBalasan && balasanTerakhirId ? (
            <Link
              href={`/surat/${balasanTerakhirId}`}
              className="inline-flex h-10 items-center rounded-lg border border-teal-700 px-4 text-sm font-semibold text-teal-900"
            >
              Buka surat keluar balasan
            </Link>
          ) : (
            <p className="rounded-lg border border-dashed border-stone-300 px-3 py-2 text-sm text-stone-500">
              Menunggu permintaan balasan dari WD (atau arsip saja).
            </p>
          )}
          <form action={finalisasiSuratMasukAction}>
            {hidden}
            <SubmitButton pendingLabel="Memproses…">
              {sudahAdaBalasan ? "Finalisasi & arsipkan surat masuk" : "Arsip saja (tanpa balasan)"}
            </SubmitButton>
          </form>
        </div>
      </section>
    );
  }

  if (isMasuk && (status === "kembali_tu" || status === "selesai" || status === "arsip") && (wd || user.role === "super_admin")) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Minta balasan ulang</h2>
        <p className="mt-1 text-sm text-stone-600">
          Jika TU perlu membuat surat keluar balasan lagi, kirim permintaan baru.
        </p>
        <form action={mintaBalasanLagiAction} className="mt-4 space-y-3">
          {hidden}
          <div className="space-y-1.5">
            <Label htmlFor="catatanBalasan">Instruksi untuk TU</Label>
            <Textarea
              id="catatanBalasan"
              name="catatan"
              required
              defaultValue="Mohon buatkan surat keluar balasan."
            />
          </div>
          <SubmitButton pendingLabel="Mengirim…">Minta TU buat balasan lagi</SubmitButton>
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
        {!punyaBerkas ? (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            Belum ada PDF. Lampirkan berkas di atas dulu — tanpa berkas tidak bisa diajukan.
          </p>
        ) : null}
        <form action={ajukanVerifikasiAction} className="mt-4 space-y-3">
          {hidden}
          {wdSelect}
          <SubmitButton pendingLabel="Mengirim…" disabled={!punyaBerkas}>
            Ajukan untuk paraf
          </SubmitButton>
        </form>
      </section>
    );
  }

  if (!isMasuk && status === "verifikasi_wd" && (wd ? wdAssigned : user.role === "super_admin")) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Paraf internal</h2>
        <p className="mt-1 text-sm text-stone-600">
          Atur posisi paraf di halaman surat asli. Bukan pengesahan — QR verifikasi ditempel Dekan nanti di halaman yang sama.
        </p>
        {!hasParafMark ? (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-semibold">Tanda paraf belum dibuat.</p>
            <p className="mt-1">
              Gambar dulu di{" "}
              <Link href={`/profil?butuh=paraf&kembali=/surat/${suratId}`} className="font-semibold underline">
                Pengaturan → Tanda paraf
              </Link>
              , lalu kembali ke surat ini untuk memaraf.
            </p>
          </div>
        ) : null}
        {hasParafMark ? (
          <form action={parafWdAction} className="mt-4 space-y-4">
            {hidden}
            <StampLayoutPanel
              fieldPrefix="paraf"
              title="Tata letak paraf pada surat"
              hint="Geser tanda paraf di atas pratinjau halaman asli. Posisi ini yang akan dicap saat Dekan mengesahkan."
              initial={parafLayoutAwal}
              suratId={suratId}
              berkasUrl={punyaBerkas ? `/api/surat/${suratId}/berkas` : null}
              mime={berkasMime}
              markKind="paraf"
              markPreviewPng={parafMarkPng}
            />
            <SubmitButton pendingLabel="Memaraf…">Paraf & teruskan ke Dekan</SubmitButton>
          </form>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-stone-300 p-3 text-sm text-stone-500">
            Tombol paraf aktif setelah tanda paraf disimpan.
          </div>
        )}
        <form action={kembalikanRevisiAction} className="mt-4 space-y-2">
          {hidden}
          <Label htmlFor="catatan">Kembalikan dengan catatan revisi</Label>
          <Textarea id="catatan" name="catatan" required />
          <SubmitButton variant="secondary" pendingLabel="Mengirim…">
            Kembalikan untuk revisi
          </SubmitButton>
        </form>
      </section>
    );
  }

  if (!isMasuk && status === "pengesahan_dekan" && dekan) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-bold">Pengesahan & tanda tangan digital</h2>
        <p className="mt-1 text-sm text-stone-600">
          Paraf WD sudah di atas surat. Atur posisi QR, lalu konfirmasi passkey untuk mengesahkan — tanpa halaman tambahan.
        </p>
        <form action={sahkanDekanAction} className="mt-4 space-y-4">
          {hidden}
          <StampLayoutPanel
            fieldPrefix="qr"
            title="Tata letak QR pada surat"
            hint={
              parafOverlays.length
                ? `Paraf WD (${parafOverlays.map((o) => o.label).join(", ")}) terlihat di pratinjau. Geser kotak QR agar tidak bertabrakan.`
                : "Belum ada paraf WD pada surat ini. Tetap bisa tempel QR."
            }
            initial={qrLayoutAwal}
            suratId={suratId}
            berkasUrl={punyaBerkas ? `/api/surat/${suratId}/berkas` : null}
            mime={berkasMime}
            markKind="qr"
            overlays={parafOverlays}
          />
          <PasskeyUnlock hasCredential={hasPasskey} expiresAt={passkeyExpires} />
          {passkeyExpires ? (
            <SubmitButton pendingLabel="Menandatangani…">Sahkan & tempel QR + paraf</SubmitButton>
          ) : (
            <p className="text-sm text-amber-800">
              Konfirmasi passkey di atas dulu — baru tombol pengesahan aktif.
            </p>
          )}
        </form>
      </section>
    );
  }

  // Panel distribusi TU untuk status terbit ada di DistribusiSuratPanel (atas).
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
