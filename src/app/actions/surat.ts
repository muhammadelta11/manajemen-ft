"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireUser } from "@/lib/session";
import { isDekan, isTU, isWakilDekan } from "@/lib/rbac";
import { arahLabel, parseArah } from "@/lib/arsip-rak";
import { readStoredFile, storeFile } from "@/lib/storage";
import { PDFDocument } from "pdf-lib";
import { notifyUser, notifyUsers, resolveTaskNotifications } from "@/lib/notifications";
import { uniqueIds, userIdsByRoles } from "@/lib/notify-targets";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateKodeTracking, logTracking } from "@/lib/tracking";
import { getDekan, getUserBrief, getWakilDekan, jabatanLabel } from "@/lib/persuratan-roles";
import { readSigningSession } from "@/lib/sign-session";
import { writeAudit } from "@/lib/audit";
import { sendEmail } from "@/lib/email";
import { fileNameFromPerihal } from "@/lib/utils";
import {
  computeSignatureHash,
  newSignatureToken,
  stampMarksOnPdf,
  type SignPayload,
  type StampMark,
} from "@/lib/sign";
import { DEFAULT_PARAF_LAYOUT, parseQrLayout } from "@/lib/dokumen-integritas";
import { extractCanonicalFromPdf, hashFileBuffer } from "@/lib/dokumen-pdf-text";
import type { SuratRow, SuratSignatureRow } from "@/lib/types";
import type { SuratStatus } from "@/lib/surat-flow";

function str(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

async function baseUrl() {
  const env = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (env) return env;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.includes("localhost") ? "http" : "https");
  return host ? `${proto}://${host}` : "";
}

function refreshAll(suratId: string) {
  revalidatePath("/surat");
  revalidatePath("/arsip");
  revalidatePath(`/surat/${suratId}`);
  revalidatePath("/disposisi");
  revalidatePath("/dashboard");
}

async function requirePasskey(userId: string, aksi: string, suratId: string) {
  const session = await readSigningSession();
  if (!session || session.uid !== userId) {
    await writeAudit({
      actorId: userId,
      aksi,
      entitas: "surat",
      entitasId: suratId,
      alasan: "sesi passkey tidak aktif",
    });
    throw new Error(
      "Konfirmasi passkey di perangkat pejabat terlebih dahulu. Login biasa tidak cukup untuk menandatangani.",
    );
  }
}

async function loadSurat(id: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("surat")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  return (data as SuratRow | null) ?? null;
}

export async function cekNomorDuplikatAction(
  nomorSurat: string,
  jenisSurat: "masuk" | "keluar",
  tanggalSurat?: string,
  excludeId?: string,
): Promise<{ duplikat: boolean; pesan: string }> {
  const user = await requireUser();
  if (!isTU(user)) return { duplikat: false, pesan: "" };
  const nomor = nomorSurat.trim();
  if (!nomor) return { duplikat: false, pesan: "" };
  const tahun = tanggalSurat ? new Date(tanggalSurat).getFullYear() : new Date().getFullYear();
  const admin = createAdminClient();
  let req = admin
    .from("surat")
    .select("id, nomor_surat")
    .eq("jenis_surat", jenisSurat)
    .eq("tahun_nomor", tahun)
    .eq("nomor_surat", nomor)
    .is("deleted_at", null)
    .limit(1);
  if (excludeId) req = req.neq("id", excludeId);
  const { data } = await req.maybeSingle();
  if (data) {
    return {
      duplikat: true,
      pesan: `Nomor surat "${nomor}" sudah dipakai pada surat ${jenisSurat} tahun ${tahun}. Ganti nomor.`,
    };
  }
  return { duplikat: false, pesan: "" };
}

async function assertBolehBuatBalasan(masukId: string) {
  const masuk = await loadSurat(masukId);
  if (!masuk || masuk.jenis_surat !== "masuk") {
    throw new Error("Surat masuk sumber balasan tidak ditemukan.");
  }
  const mintaAt = (masuk as SuratRow).minta_balasan_at;
  if (!mintaAt) {
    throw new Error(
      "Belum ada permintaan balasan dari Wakil Dekan. Tunggu instruksi WD, atau WD harus meminta balasan lagi.",
    );
  }
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("surat")
    .select("id, nomor_surat, created_at")
    .eq("balasan_dari_id", masukId)
    .gte("created_at", mintaAt)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing) {
    throw new Error(
      `Balasan untuk instruksi WD ini sudah dibuat (${existing.nomor_surat}). Tidak bisa membuat lagi kecuali WD meminta ulang.`,
    );
  }
}

/* ─────────────────────────── Registrasi / Draf ─────────────────────────── */

export async function createSuratAction(formData: FormData) {
  const user = await requireUser();
  if (!isTU(user)) throw new Error("Hanya Tata Usaha yang dapat meregistrasi surat.");

  const jenisSurat = str(formData.get("jenisSurat")) as "masuk" | "keluar";
  const nomorSurat = str(formData.get("nomorSurat"));
  const perihal = str(formData.get("perihal"));
  const asalTujuan = str(formData.get("asalTujuan"));
  const ringkasan = str(formData.get("ringkasan")) || null;
  const kategoriSuratId = str(formData.get("kategoriSuratId")) || null;
  const templateId = str(formData.get("templateId")) || null;
  const arahArsip = parseArah(str(formData.get("arahArsip")), jenisSurat === "keluar" ? "tu" : "dekan");
  const tanggalSurat = str(formData.get("tanggalSurat"));
  const tanggalTerimaKirim = str(formData.get("tanggalTerimaKirim"));
  const balasanDariId = str(formData.get("balasanDariId")) || null;

  if (!nomorSurat || !perihal || !asalTujuan || !tanggalSurat) {
    throw new Error("Nomor, perihal, asal/tujuan, dan tanggal wajib diisi.");
  }
  if (balasanDariId && jenisSurat !== "keluar") {
    throw new Error("Balasan surat masuk harus berupa surat keluar.");
  }

  const tahunNomor = new Date(tanggalSurat).getFullYear();
  const admin = createAdminClient();

  const file = formData.get("file");
  if (jenisSurat === "keluar" && (!(file instanceof File) || file.size <= 0)) {
    throw new Error("Surat keluar wajib menyertakan berkas PDF yang sudah dibuat TU.");
  }

  const cekDup = await cekNomorDuplikatAction(nomorSurat, jenisSurat, tanggalSurat);
  if (cekDup.duplikat) throw new Error(cekDup.pesan);

  if (balasanDariId) {
    await assertBolehBuatBalasan(balasanDariId);
  }

  let fileMeta: Awaited<ReturnType<typeof storeFile>> | null = null;
  if (file instanceof File && file.size > 0) {
    fileMeta = await storeFile("surat", file);
  }

  const kodeTracking = await generateKodeTracking(jenisSurat, tahunNomor);

  let status: SuratRow["status"];
  let holderId: string | null = null;

  if (jenisSurat === "masuk") {
    // Softfile masuk via TU juga masuk antrean sortir dulu (sama jalur publik/scan).
    status = "menunggu_tu";
    holderId = user.id;
  } else {
    status = "draf";
    holderId = user.id;
  }

  const barisSurat = {
    jenis_surat: jenisSurat,
    kategori_surat_id: kategoriSuratId,
    template_id: templateId,
    arah_arsip: arahArsip,
    nomor_surat: nomorSurat,
    tahun_nomor: tahunNomor,
    tanggal_surat: tanggalSurat,
    tanggal_terima_kirim: tanggalTerimaKirim || tanggalSurat,
    asal_tujuan: asalTujuan,
    perihal,
    ringkasan,
    kode_tracking: kodeTracking,
    kanal: str(formData.get("kanal")) || "softfile",
    balasan_dari_id: balasanDariId,
    current_holder_id: holderId,
    status,
    created_by: user.id,
    file_arsip_key: fileMeta?.key ?? null,
    file_arsip_mime: fileMeta?.mime ?? null,
    file_arsip_size: fileMeta?.size ?? null,
    file_arsip_checksum: fileMeta?.checksum ?? null,
  };

  let { data: surat, error } = await admin.from("surat").insert(barisSurat).select("id").single();
  if (error && /balasan_dari_id|schema cache/i.test(error.message)) {
    const { balasan_dari_id: _drop, ...tanpaBalasan } = barisSurat;
    ({ data: surat, error } = await admin.from("surat").insert(tanpaBalasan).select("id").single());
    if (!error && balasanDariId) {
      // Kolom belum ada — jejak tetap dicatat di surat masuk di bawah.
    }
  }

  if (error || !surat) throw new Error(error?.message ?? "Gagal menyimpan surat.");

  const label = `${nomorSurat} — ${perihal}`;

  if (jenisSurat === "masuk") {
    await logTracking({
      suratId: surat.id,
      status: "menunggu_tu",
      judul: "Surat masuk dicatat Tata Usaha",
      keterangan: `Kode pelacakan ${kodeTracking}. Menunggu sortir manual.`,
      actorId: user.id,
      actorNama: user.name,
    });
  } else {
    await logTracking({
      suratId: surat.id,
      status: "draf",
      judul: balasanDariId
        ? "Draf surat keluar (balasan) dibuat Tata Usaha"
        : "Draf surat keluar dibuat Tata Usaha",
      keterangan: balasanDariId
        ? `Balasan untuk surat masuk. Kode ${kodeTracking}.`
        : `Kode pelacakan ${kodeTracking} diterbitkan.`,
      actorId: user.id,
      actorNama: user.name,
    });
    if (balasanDariId) {
      await logTracking({
        suratId: balasanDariId,
        status: "kembali_tu",
        judul: "Surat keluar balasan disusun Tata Usaha",
        keterangan: `${nomorSurat} — menunggu paraf WD, pengesahan Dekan, lalu pengiriman.`,
        actorId: user.id,
        actorNama: user.name,
        isPublic: true,
      });
      refreshAll(balasanDariId);
    }
  }

  refreshAll(surat.id);
  return surat.id as string;
}

/** TU mengesahkan usulan sortir: kategori dan tujuan surat. */
export async function sahkanSortirAction(formData: FormData) {
  const user = await requireUser();
  if (!isTU(user)) throw new Error("Hanya Tata Usaha yang dapat mengesahkan sortir surat.");

  const suratId = str(formData.get("suratId"));
  const kategoriId = str(formData.get("kategoriSuratId"));
  const arah = parseArah(str(formData.get("arahArsip")));
  if (!suratId || !kategoriId) throw new Error("Kategori dan tujuan wajib dipilih.");

  const surat = await loadSurat(suratId);
  if (!surat) throw new Error("Surat tidak ditemukan.");
  if (surat.status !== "menunggu_tu" && surat.status !== "valid_tu") {
    throw new Error("Sortir hanya bisa diubah sebelum surat dikirim ke tujuan.");
  }

  const admin = createAdminClient();
  const { data: kategori } = await admin.from("kategori_surat").select("nama").eq("id", kategoriId).maybeSingle();
  if (!kategori) throw new Error("Kategori tidak ditemukan.");

  const sudahValid = surat.status === "valid_tu";
  const { error } = await admin
    .from("surat")
    .update({ kategori_surat_id: kategoriId, arah_arsip: arah, status: "valid_tu" })
    .eq("id", suratId);
  if (error) throw new Error(error.message);

  await logTracking({
    suratId,
    status: "valid_tu",
    judul: sudahValid ? "Sortir diperbarui Tata Usaha" : "Sortir disahkan Tata Usaha",
    keterangan: `${kategori.nama} · ${arahLabel(arah)}`,
    actorId: user.id,
    actorNama: user.name,
    isPublic: true,
  });

  refreshAll(suratId);
}

/* ─────────────────────── Surat Masuk: Dekan → WD → TU ─────────────────── */

/** Dekan: untuk diketahui / arsip tanpa disposisi WD & tanpa balasan. */
export async function arsipkanDekanAction(formData: FormData) {
  const user = await requireUser();
  if (!isDekan(user)) throw new Error("Hanya Dekan yang dapat mengarsipkan surat masuk.");

  const suratId = str(formData.get("suratId"));
  const catatan = str(formData.get("catatan")) || "Untuk diketahui — diarsipkan tanpa disposisi.";
  const surat = await loadSurat(suratId);
  if (!surat || surat.jenis_surat !== "masuk" || surat.status !== "menunggu_dekan") {
    throw new Error("Surat tidak dalam status menunggu disposisi Dekan.");
  }

  const admin = createAdminClient();
  await admin
    .from("surat")
    .update({ status: "selesai", current_holder_id: null, minta_balasan_at: null })
    .eq("id", suratId);

  await logTracking({
    suratId,
    status: "selesai",
    judul: "Dekan: untuk diketahui / diarsipkan",
    keterangan: catatan,
    actorId: user.id,
    actorNama: user.name,
    isPublic: true,
  });

  await resolveTaskNotifications({
    userId: user.id,
    suratId,
    tipes: ["surat_menunggu_dekan"],
  });

  const targets = await userIdsByRoles(["super_admin", "admin_arsip"], user.id);
  await notifyUsers(targets, {
    tipe: "alur_surat",
    judul: "Surat masuk diarsipkan Dekan",
    pesan: `${surat.nomor_surat} — ${surat.perihal}`,
    linkPath: `/surat/${suratId}`,
  });

  refreshAll(suratId);
}

export async function disposisiDekanAction(formData: FormData) {
  const user = await requireUser();
  if (!isDekan(user)) throw new Error("Hanya Dekan yang dapat mendisposisikan surat masuk.");

  const suratId = str(formData.get("suratId"));
  const wdUserId = str(formData.get("wdUserId"));
  const catatan = str(formData.get("catatan"));
  const batasWaktu = str(formData.get("batasWaktu")) || null;

  if (!suratId || !wdUserId || !catatan) {
    throw new Error("Wakil Dekan tujuan dan catatan disposisi wajib diisi.");
  }

  const surat = await loadSurat(suratId);
  if (!surat || surat.jenis_surat !== "masuk" || surat.status !== "menunggu_dekan") {
    throw new Error("Surat tidak dalam status menunggu disposisi Dekan.");
  }

  const admin = createAdminClient();
  const wd = await getUserBrief(wdUserId);

  await admin.from("disposisi").insert({
    surat_id: suratId,
    dari_user_id: user.id,
    tujuan_user_id: wdUserId,
    tujuan_jabatan: jabatanLabel(wd?.jabatan_struktural),
    catatan_disposisi: catatan,
    batas_waktu: batasWaktu,
    depth: 1,
    status_tindak_lanjut: "belum",
  });

  await admin
    .from("surat")
    .update({
      status: "di_wd",
      assigned_wd_id: wdUserId,
      current_holder_id: wdUserId,
      arah_arsip: parseArah(wd?.jabatan_struktural, "dekan"),
    })
    .eq("id", suratId);

  await logTracking({
    suratId,
    status: "di_wd",
    judul: `Didisposisikan ke ${jabatanLabel(wd?.jabatan_struktural)}`,
    keterangan: "Surat sudah di meja Wakil Dekan, menunggu tindak lanjut.",
    actorId: user.id,
    actorNama: user.name,
    isPublic: true,
  });
  await logTracking({
    suratId,
    status: "di_wd",
    judul: "Catatan disposisi (internal)",
    keterangan: catatan,
    actorId: user.id,
    actorNama: user.name,
    isPublic: false,
  });

  const pantau = await userIdsByRoles(["super_admin", "admin_arsip"], user.id);
  await Promise.all([
    notifyUser({
      userId: wdUserId,
      tipe: "disposisi_baru",
      judul: "Disposisi baru dari Dekan",
      pesan: `${surat.nomor_surat}: ${catatan.slice(0, 160)}`,
      linkPath: `/surat/${suratId}`,
    }),
    notifyUsers(pantau, {
      tipe: "disposisi_dibuat",
      judul: "Dekan mendisposisikan surat",
      pesan: `${surat.nomor_surat} — ${surat.perihal}`,
      linkPath: `/surat/${suratId}`,
    }),
    resolveTaskNotifications({
      userId: user.id,
      suratId,
      tipes: ["surat_menunggu_dekan"],
    }),
  ]);

  refreshAll(suratId);
}

export async function tindakLanjutWdAction(formData: FormData) {
  const user = await requireUser();
  const suratId = str(formData.get("suratId"));
  const catatan = str(formData.get("catatan"));
  const aksi = str(formData.get("aksiWd")) || "balasan"; // balasan | arsip
  if (!suratId || !catatan) throw new Error("Catatan tindak lanjut wajib diisi.");

  const surat = await loadSurat(suratId);
  if (!surat || surat.status !== "di_wd") throw new Error("Surat tidak dalam tahap tindak lanjut WD.");
  if (!isWakilDekan(user) || (surat.assigned_wd_id !== user.id && user.role !== "super_admin")) {
    throw new Error("Hanya Wakil Dekan yang ditunjuk yang dapat menindaklanjuti.");
  }

  const butuhBalasan = aksi !== "arsip";
  const admin = createAdminClient();
  await admin
    .from("disposisi")
    .update({
      status_tindak_lanjut: "selesai",
      catatan_tindak_lanjut: catatan,
      selesai_at: new Date().toISOString(),
    })
    .eq("surat_id", suratId)
    .eq("tujuan_user_id", user.id);

  {
    const patch: Record<string, unknown> = {
      status: "kembali_tu",
      current_holder_id: surat.created_by,
      minta_balasan_at: butuhBalasan ? new Date().toISOString() : null,
    };
    let { error } = await admin.from("surat").update(patch).eq("id", suratId);
    if (error && /minta_balasan_at|schema cache/i.test(error.message)) {
      const { minta_balasan_at: _drop, ...dasar } = patch;
      ({ error } = await admin.from("surat").update(dasar).eq("id", suratId));
    }
    if (error) throw new Error(error.message);
  }

  await logTracking({
    suratId,
    status: "kembali_tu",
    judul: butuhBalasan
      ? "WD meminta TU buatkan balasan"
      : "WD: arsip saja (tanpa balasan)",
    keterangan: "Berkas dikembalikan ke Tata Usaha untuk finalisasi.",
    actorId: user.id,
    actorNama: user.name,
    isPublic: true,
  });
  await logTracking({
    suratId,
    status: "kembali_tu",
    judul: "Catatan tindak lanjut (internal)",
    keterangan: catatan,
    actorId: user.id,
    actorNama: user.name,
    isPublic: false,
  });

  const dekan = await getDekan();
  const targets = uniqueIds(
    [surat.created_by],
    dekan ? [dekan.id] : [],
    await userIdsByRoles(["super_admin", "admin_arsip"], user.id),
  ).filter((id) => id !== user.id);
  await notifyUsers(targets, {
    tipe: "tindak_lanjut_selesai",
    judul: butuhBalasan ? "WD: buat surat balasan" : "WD: arsipkan surat masuk",
    pesan: `${surat.nomor_surat}: ${catatan.slice(0, 180)}`,
    linkPath: `/surat/${suratId}`,
  });

  await resolveTaskNotifications({
    userId: user.id,
    suratId,
    tipes: ["disposisi_baru"],
  });

  refreshAll(suratId);
}

export async function finalisasiSuratMasukAction(formData: FormData) {
  const user = await requireUser();
  if (!isTU(user)) throw new Error("Hanya Tata Usaha yang dapat memfinalisasi surat.");

  const suratId = str(formData.get("suratId"));
  const surat = await loadSurat(suratId);
  if (!surat || surat.status !== "kembali_tu") throw new Error("Surat belum siap difinalisasi.");

  const admin = createAdminClient();
  await admin
    .from("surat")
    .update({ status: "selesai", current_holder_id: null })
    .eq("id", suratId);

  await logTracking({
    suratId,
    status: "selesai",
    judul: "Surat diselesaikan & diarsipkan Tata Usaha",
    actorId: user.id,
    actorNama: user.name,
  });

  refreshAll(suratId);
}

/* ─────────── Surat Keluar: TU → WD (paraf/revisi) → Dekan (TTD) → TU ────── */

export async function ajukanVerifikasiAction(formData: FormData) {
  const user = await requireUser();
  if (!isTU(user)) throw new Error("Hanya Tata Usaha yang dapat mengajukan surat keluar.");

  const suratId = str(formData.get("suratId"));
  const wdUserId = str(formData.get("wdUserId"));
  if (!suratId || !wdUserId) throw new Error("Pilih Wakil Dekan pemverifikasi.");

  const surat = await loadSurat(suratId);
  if (!surat || surat.jenis_surat !== "keluar" || !["draf", "revisi"].includes(surat.status)) {
    throw new Error("Surat keluar tidak dalam status draf/revisi.");
  }
  if (!surat.file_arsip_key) {
    throw new Error("Belum ada berkas PDF. Unggah surat keluar dulu sebelum diajukan ke WD.");
  }

  const admin = createAdminClient();
  const wd = await getUserBrief(wdUserId);
  await admin
    .from("surat")
    .update({
      status: "verifikasi_wd",
      assigned_wd_id: wdUserId,
      current_holder_id: wdUserId,
      catatan_revisi: null,
    })
    .eq("id", suratId);

  await logTracking({
    suratId,
    status: "verifikasi_wd",
    judul: `Diajukan ke ${jabatanLabel(wd?.jabatan_struktural)} untuk paraf`,
    actorId: user.id,
    actorNama: user.name,
    isPublic: false,
  });

  await notifyUser({
    userId: wdUserId,
    tipe: "verifikasi_surat",
    judul: "Surat keluar menunggu paraf Anda",
    pesan: `${surat.nomor_surat} — ${surat.perihal}`,
    linkPath: `/surat/${suratId}`,
  });

  refreshAll(suratId);
}

export async function parafWdAction(formData: FormData) {
  const user = await requireUser();
  const suratId = str(formData.get("suratId"));
  const surat = await loadSurat(suratId);
  if (!surat || surat.status !== "verifikasi_wd") throw new Error("Surat tidak dalam tahap verifikasi.");
  if (!isWakilDekan(user) || (surat.assigned_wd_id !== user.id && user.role !== "super_admin")) {
    throw new Error("Hanya Wakil Dekan yang ditunjuk yang dapat memaraf.");
  }

  const parafLayout = parseQrLayout({
    page: Number(str(formData.get("parafPage")) || DEFAULT_PARAF_LAYOUT.page),
    xPct: Number(str(formData.get("parafXPct")) || DEFAULT_PARAF_LAYOUT.xPct),
    yPct: Number(str(formData.get("parafYPct")) || DEFAULT_PARAF_LAYOUT.yPct),
    sizePct: Number(str(formData.get("parafSizePct")) || DEFAULT_PARAF_LAYOUT.sizePct),
  });

  const me = await getUserBrief(user.id);
  const signedAt = new Date().toISOString();
  const payload: SignPayload = {
    surat: suratPayload(surat),
    penanda: {
      id: user.id,
      nama: user.name,
      nidn_nip: me?.nidn_nip ?? "",
      jabatan: jabatanLabel(me?.jabatan_struktural),
      tipe: "paraf",
    },
    signed_at: signedAt,
    stamp_layout: parafLayout,
  };

  const admin = createAdminClient();
  const { data: markRow } = await admin
    .from("users")
    .select("paraf_mark")
    .eq("id", user.id)
    .maybeSingle();
  const parafImage = (markRow?.paraf_mark as string | null) ?? null;
  if (!parafImage) {
    const { redirect } = await import("next/navigation");
    redirect(`/profil?butuh=paraf&kembali=/surat/${suratId}`);
  }

  await admin.from("surat_signature").insert({
    surat_id: suratId,
    token: newSignatureToken(),
    tipe: "paraf",
    penanda_user_id: user.id,
    penanda_nama: user.name,
    penanda_jabatan: jabatanLabel(me?.jabatan_struktural),
    hash_sha256: computeSignatureHash(payload),
    payload,
    paraf_image: parafImage as string,
    signed_at: signedAt,
  });

  const { error: prefParafErr } = await admin
    .from("users")
    .update({ paraf_layout: parafLayout })
    .eq("id", user.id);
  if (prefParafErr && !/paraf_layout|schema cache/i.test(prefParafErr.message)) {
    /* non-fatal */
  }

  const dekan = await getDekan();
  await admin
    .from("surat")
    .update({ status: "pengesahan_dekan", current_holder_id: dekan?.id ?? null })
    .eq("id", suratId);

  await logTracking({
    suratId,
    status: "pengesahan_dekan",
    judul: `Diparaf ${jabatanLabel(me?.jabatan_struktural)}`,
    actorId: user.id,
    actorNama: user.name,
    isPublic: false,
  });

  await writeAudit({
    actorId: user.id,
    aksi: "paraf_wd",
    entitas: "surat",
    entitasId: suratId,
    detail: { nomor: surat.nomor_surat },
  });

  // Sticky hanya untuk Dekan; pantau lain pakai tipe info (boleh ditandai dibaca)
  if (dekan && dekan.id !== user.id) {
    await notifyUser({
      userId: dekan.id,
      tipe: "surat_pengesahan",
      judul: "Surat keluar menunggu pengesahan Dekan",
      pesan: `${surat.nomor_surat} — ${surat.perihal}`,
      linkPath: `/surat/${suratId}`,
    });
  }
  const pantau = uniqueIds(
    [surat.created_by],
    await userIdsByRoles(["super_admin", "admin_arsip"], user.id),
  ).filter((id) => id !== user.id && id !== dekan?.id);
  await notifyUsers(pantau, {
    tipe: "alur_surat",
    judul: "Surat diparaf WD — menunggu Dekan",
    pesan: `${surat.nomor_surat} — ${surat.perihal}`,
    linkPath: `/surat/${suratId}`,
  });

  await resolveTaskNotifications({
    userId: user.id,
    suratId,
    tipes: ["verifikasi_surat"],
  });

  refreshAll(suratId);
}

export async function kembalikanRevisiAction(formData: FormData) {
  const user = await requireUser();
  const suratId = str(formData.get("suratId"));
  const catatan = str(formData.get("catatan"));
  if (!suratId || !catatan) throw new Error("Catatan revisi wajib diisi.");

  const surat = await loadSurat(suratId);
  if (!surat || surat.status !== "verifikasi_wd") throw new Error("Surat tidak dalam tahap verifikasi.");
  if (!isWakilDekan(user) || (surat.assigned_wd_id !== user.id && user.role !== "super_admin")) {
    throw new Error("Hanya Wakil Dekan yang ditunjuk yang dapat mengembalikan.");
  }

  const admin = createAdminClient();
  await admin
    .from("surat")
    .update({ status: "revisi", current_holder_id: surat.created_by, catatan_revisi: catatan })
    .eq("id", suratId);

  await logTracking({
    suratId,
    status: "revisi",
    judul: "Dikembalikan untuk revisi",
    keterangan: catatan,
    actorId: user.id,
    actorNama: user.name,
    isPublic: false,
  });

  await notifyUser({
    userId: surat.created_by,
    tipe: "surat_revisi",
    judul: "Surat keluar perlu revisi",
    pesan: `${surat.nomor_surat}: ${catatan.slice(0, 160)}`,
    linkPath: `/surat/${suratId}`,
  });

  await resolveTaskNotifications({
    userId: user.id,
    suratId,
    tipes: ["verifikasi_surat"],
  });

  refreshAll(suratId);
}

export async function sahkanDekanAction(formData: FormData) {
  const user = await requireUser();
  if (!isDekan(user)) throw new Error("Hanya Dekan yang dapat mengesahkan surat.");

  const suratId = str(formData.get("suratId"));
  const surat = await loadSurat(suratId);
  if (!surat || surat.jenis_surat !== "keluar" || surat.status !== "pengesahan_dekan") {
    throw new Error("Surat tidak dalam tahap pengesahan Dekan.");
  }
  await requirePasskey(user.id, "ttd_ditolak", suratId);

  const qrLayout = parseQrLayout({
    page: Number(str(formData.get("qrPage")) || -1),
    xPct: Number(str(formData.get("qrXPct")) || 72),
    yPct: Number(str(formData.get("qrYPct")) || 78),
    sizePct: Number(str(formData.get("qrSizePct")) || 14),
  });

  const admin = createAdminClient();
  const me = await getUserBrief(user.id);
  const signedAt = new Date().toISOString();
  const token = newSignatureToken();

  const payload: SignPayload = {
    surat: suratPayload(surat),
    penanda: {
      id: user.id,
      nama: user.name,
      nidn_nip: me?.nidn_nip ?? "",
      jabatan: jabatanLabel(me?.jabatan_struktural),
      tipe: "tanda_tangan",
    },
    signed_at: signedAt,
    stamp_layout: qrLayout,
  };
  const hash = computeSignatureHash(payload);

  await admin.from("surat_signature").insert({
    surat_id: suratId,
    token,
    tipe: "tanda_tangan",
    penanda_user_id: user.id,
    penanda_nama: user.name,
    penanda_jabatan: jabatanLabel(me?.jabatan_struktural),
    hash_sha256: hash,
    payload,
    signed_at: signedAt,
  });

  // Paraf + QR dicap ke halaman asli — tanpa lembar tambahan
  const { data: sigs } = await admin
    .from("surat_signature")
    .select("*")
    .eq("surat_id", suratId)
    .order("signed_at", { ascending: true });

  const verifyUrl = `${await baseUrl()}/verifikasi/${token}`;

  let isiTeksHash: string | null = null;
  let isiTeksCanonical: string | null = null;
  let fileChecksum = surat.file_arsip_checksum;
  let signedPdf: Buffer | null = null;
  let signedName = fileNameFromPerihal(surat.perihal);

  if (surat.file_arsip_key && (surat.file_arsip_mime ?? "").includes("pdf")) {
    const asli = await readStoredFile(surat.file_arsip_key);
    fileChecksum = hashFileBuffer(asli);
    // Jangan OCR di jalur TTD — PDF gambar membuat pengesahan lambat/timeout.
    // Sidik file (checksum) tetap dihitung; OCR opsional saat /cek jika diperlukan.
    const teks = await extractCanonicalFromPdf(asli, { ocr: false });
    if (teks.rawLength > 20) {
      isiTeksHash = teks.textHash;
      isiTeksCanonical = teks.canonical.slice(0, 200_000);
    }

    const marks: StampMark[] = [];
    for (const s of (sigs as SuratSignatureRow[] | null) ?? []) {
      if (s.tipe !== "paraf" || !s.paraf_image) continue;
      const pl = parseQrLayout(
        (s.payload as SignPayload | null)?.stamp_layout ?? DEFAULT_PARAF_LAYOUT,
      );
      marks.push({ kind: "paraf", pngBase64: s.paraf_image, layout: pl });
    }
    marks.push({ kind: "qr", verifyUrl, layout: qrLayout });

    signedPdf = await stampMarksOnPdf(asli, marks);
  }

  if (!signedPdf) {
    throw new Error("Berkas PDF surat wajib ada untuk pengesahan tanpa halaman tambahan.");
  }

  const signedChecksum = hashFileBuffer(signedPdf);
  const updateSurat: Record<string, unknown> = {
    status: "terbit",
    current_holder_id: surat.created_by,
    is_signed: true,
    signed_pdf_base64: signedPdf.toString("base64"),
    signed_file_name: signedName,
    signed_pdf_checksum: signedChecksum,
    file_arsip_checksum: fileChecksum,
    qr_layout: qrLayout,
  };
  if (isiTeksHash) {
    updateSurat.isi_teks_hash = isiTeksHash;
    updateSurat.isi_teks_canonical = isiTeksCanonical;
  }

  let { error: updErr } = await admin.from("surat").update(updateSurat).eq("id", suratId);
  if (updErr && /isi_teks|qr_layout|signed_pdf_checksum|schema cache/i.test(updErr.message)) {
    const {
      isi_teks_hash: _a,
      isi_teks_canonical: _b,
      qr_layout: _c,
      signed_pdf_checksum: _d,
      ...dasar
    } = updateSurat;
    ({ error: updErr } = await admin.from("surat").update(dasar).eq("id", suratId));
  }
  if (updErr) throw new Error(updErr.message);

  // Simpan preferensi layout QR Dekan untuk TTD berikutnya
  const { error: prefErr } = await admin
    .from("users")
    .update({ ttd_qr_layout: qrLayout })
    .eq("id", user.id);
  if (prefErr && !/ttd_qr_layout|schema cache/i.test(prefErr.message)) {
    /* non-fatal */
  }

  await logTracking({
    suratId,
    status: "terbit",
    judul: "Disahkan & ditandatangani Dekan secara digital",
    keterangan:
      "Paraf & QR ditempel pada halaman surat asli (tanpa lembar tambahan). Hash berkas + teks disimpan untuk cek keaslian.",
    actorId: user.id,
    actorNama: user.name,
  });

  await writeAudit({
    actorId: user.id,
    aksi: "ttd_dekan",
    entitas: "surat",
    entitasId: suratId,
    detail: { nomor: surat.nomor_surat, hash },
  });

  void sendEmail({
    to: user.email,
    subject: `Tanda tangan digital: ${surat.nomor_surat}`,
    text: `Halo ${user.name},\n\nAkun Dekan baru saja menandatangani surat "${surat.perihal}" (${surat.nomor_surat}).\nWaktu: ${new Date(signedAt).toLocaleString("id-ID")}.\nJika ini bukan Anda, segera ganti kata sandi dan hubungi Tata Usaha.\n`,
  });

  await notifyUser({
    userId: user.id,
    tipe: "ttd_dekan",
    judul: "Tanda tangan digital tercatat",
    pesan: `${surat.nomor_surat} — ${surat.perihal}. Jika bukan Anda, ganti kata sandi.`,
    linkPath: `/surat/${suratId}`,
  });

  const targets = uniqueIds(
    [surat.created_by],
    await userIdsByRoles(["super_admin"], user.id),
  ).filter((id) => id !== user.id);
  await notifyUsers(targets, {
    tipe: "surat_disahkan",
    judul: "Surat keluar telah disahkan Dekan",
    pesan: `${surat.nomor_surat} — ${surat.perihal}`,
    linkPath: `/surat/${suratId}`,
  });

  await resolveTaskNotifications({
    userId: user.id,
    suratId,
    tipes: ["surat_pengesahan"],
  });

  refreshAll(suratId);
}

export async function terbitkanAction(formData: FormData) {
  const user = await requireUser();
  if (!isTU(user)) throw new Error("Hanya Tata Usaha yang dapat menerbitkan surat.");

  const suratId = str(formData.get("suratId"));
  const surat = await loadSurat(suratId);
  if (!surat || surat.status !== "terbit") throw new Error("Surat belum disahkan.");

  const admin = createAdminClient();
  await admin
    .from("surat")
    .update({ status: "arsip", current_holder_id: null })
    .eq("id", suratId);

  await logTracking({
    suratId,
    status: "arsip",
    judul: "Surat diterbitkan & didistribusikan",
    keterangan: "Dokumen final tersedia untuk diunduh.",
    actorId: user.id,
    actorNama: user.name,
  });

  // Jika ini balasan surat masuk → tandai masuk selesai (sudah dibalas)
  const masukId = (surat as SuratRow).balasan_dari_id;
  if (masukId) {
    const masuk = await loadSurat(masukId);
    if (masuk && masuk.jenis_surat === "masuk" && !["selesai", "arsip", "dibatalkan"].includes(masuk.status)) {
      await admin
        .from("surat")
        .update({ status: "selesai", current_holder_id: null })
        .eq("id", masukId);
      await logTracking({
        suratId: masukId,
        status: "selesai",
        judul: "Selesai (sudah dibalas)",
        keterangan: `Ditutup otomatis setelah surat keluar ${surat.nomor_surat} diarsipkan.`,
        actorId: user.id,
        actorNama: user.name,
        isPublic: true,
      });
      refreshAll(masukId);
    }
  }

  refreshAll(suratId);
}

function suratPayload(s: SuratRow): SignPayload["surat"] {
  return {
    jenis_surat: s.jenis_surat,
    nomor_surat: s.nomor_surat,
    tahun_nomor: s.tahun_nomor,
    tanggal_surat: String(s.tanggal_surat).slice(0, 10),
    perihal: s.perihal,
    asal_tujuan: s.asal_tujuan,
    kode_tracking: s.kode_tracking,
    file_arsip_checksum: s.file_arsip_checksum,
  };
}

/** TU memotret surat kertas lalu menyimpannya sebagai PDF arsip. */
export async function createScanSuratAction(formData: FormData) {
  const user = await requireUser();
  if (!isTU(user)) throw new Error("Hanya Tata Usaha yang dapat memindai surat.");

  const nomorSurat = str(formData.get("nomorSurat"));
  const perihal = str(formData.get("perihal"));
  const asalTujuan = str(formData.get("asalTujuan"));
  const tanggalSurat = str(formData.get("tanggalSurat"));
  const ringkasan = str(formData.get("ringkasan")) || null;
  const arahArsip = parseArah(str(formData.get("arahArsip")), "dekan");
  const pages = formData
    .getAll("halaman")
    .filter((f): f is File => f instanceof File && f.size > 0);

  if (!nomorSurat || !perihal || !asalTujuan || !tanggalSurat) {
    throw new Error("Nomor, perihal, asal, dan tanggal wajib diisi.");
  }
  if (pages.length === 0) throw new Error("Ambil minimal satu foto halaman surat.");
  if (pages.length > 6) throw new Error("Maksimal 6 halaman sekali pindai.");

  const pdf = await PDFDocument.create();
  for (const pageFile of pages) {
    const bytes = new Uint8Array(await pageFile.arrayBuffer());
    const image =
      pageFile.type === "image/png" ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    const sheet = pdf.addPage([image.width, image.height]);
    sheet.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  }
  const pdfBytes = await pdf.save();
  const file = new File([Buffer.from(pdfBytes)], "scan-surat.pdf", { type: "application/pdf" });
  const fileMeta = await storeFile("surat", file);

  const tahunNomor = new Date(tanggalSurat).getFullYear();
  const kodeTracking = await generateKodeTracking("masuk", tahunNomor);
  const admin = createAdminClient();
  // Jalur kertas: scan → PDF → sortir manual (sama seperti softfile publik), baru dikirim.
  const { data: surat, error } = await admin
    .from("surat")
    .insert({
      jenis_surat: "masuk",
      arah_arsip: arahArsip,
      nomor_surat: nomorSurat,
      tahun_nomor: tahunNomor,
      tanggal_surat: tanggalSurat,
      tanggal_terima_kirim: tanggalSurat,
      asal_tujuan: asalTujuan,
      perihal,
      ringkasan,
      kode_tracking: kodeTracking,
      kanal: "hardcopy",
      current_holder_id: user.id,
      status: "menunggu_tu",
      created_by: user.id,
      file_arsip_key: fileMeta.key,
      file_arsip_mime: fileMeta.mime,
      file_arsip_size: fileMeta.size,
      file_arsip_checksum: fileMeta.checksum,
    })
    .select("id")
    .single();
  if (error || !surat) throw new Error(error?.message ?? "Gagal menyimpan hasil pindai.");

  await logTracking({
    suratId: surat.id,
    status: "menunggu_tu",
    judul: "Surat kertas dipindai Tata Usaha",
    keterangan: `${pages.length} halaman digabung PDF. Kode ${kodeTracking}. Serahkan kode ke pengantar, lalu sortir.`,
    actorId: user.id,
    actorNama: user.name,
  });
  refreshAll(surat.id);
  return { id: surat.id as string, kode: kodeTracking };
}

/** TU mengirim surat yang sudah valid/sortir ke tujuan. */
export async function terimaSuratAplikasiAction(formData: FormData) {
  const user = await requireUser();
  if (!isTU(user)) throw new Error("Hanya Tata Usaha yang dapat mengirim surat ke tujuan.");
  const suratId = str(formData.get("suratId"));
  const surat = await loadSurat(suratId);
  if (!surat || surat.status !== "valid_tu" || !surat.kategori_surat_id) {
    throw new Error("Sahkan sortir dulu hingga status menjadi Sortir disahkan Tata Usaha.");
  }
  if (!surat.file_arsip_key) {
    throw new Error("Belum ada berkas terlampir. Unggah/scan berkas dulu sebelum mengirim ke tujuan.");
  }

  const arah = surat.arah_arsip || "tu";
  const admin = createAdminClient();
  const label = `${surat.nomor_surat} — ${surat.perihal}`;

  if (arah === "dekan") {
    const dekan = await getDekan();
    await admin
      .from("surat")
      .update({ status: "menunggu_dekan", current_holder_id: dekan?.id ?? null })
      .eq("id", suratId);
    await logTracking({
      suratId,
      status: "menunggu_dekan",
      judul: "Diteruskan ke Dekan",
      keterangan: "Surat sudah sampai di meja Dekan, menunggu disposisi.",
      actorId: user.id,
      actorNama: user.name,
    });
    if (dekan) {
      await notifyUser({
        userId: dekan.id,
        tipe: "surat_menunggu_dekan",
        judul: "Surat masuk menunggu disposisi",
        pesan: label,
        linkPath: `/surat/${suratId}`,
      });
    }
    refreshAll(suratId);
    return;
  }

  if (arah === "wd1" || arah === "wd2" || arah === "wd3") {
    const wd = (await getWakilDekan()).find((row) => row.jabatan_struktural === arah);
    if (!wd) throw new Error(`${arahLabel(arah)} belum memiliki akun aktif.`);
    await admin
      .from("surat")
      .update({ status: "di_wd", assigned_wd_id: wd.id, current_holder_id: wd.id })
      .eq("id", suratId);
    await logTracking({
      suratId,
      status: "di_wd",
      judul: `Diteruskan ke ${arahLabel(arah)}`,
      keterangan: "Surat sudah sampai di meja tujuan, menunggu tindak lanjut.",
      actorId: user.id,
      actorNama: user.name,
    });
    await notifyUser({
      userId: wd.id,
      tipe: "disposisi_baru",
      judul: "Surat masuk untuk Anda",
      pesan: label,
      linkPath: `/surat/${suratId}`,
    });
    refreshAll(suratId);
    return;
  }

  await admin.from("surat").update({ status: "selesai", current_holder_id: null }).eq("id", suratId);
  await logTracking({
    suratId,
    status: "selesai",
    judul: `Disimpan untuk ${arahLabel(arah)}`,
    keterangan: "Surat ini tidak diteruskan ke Dekan.",
    actorId: user.id,
    actorNama: user.name,
  });
  refreshAll(suratId);
}

/** WD meminta TU membuat surat keluar balasan lagi (setelah siklus sebelumnya). */
export async function mintaBalasanLagiAction(formData: FormData) {
  const user = await requireUser();
  if (!isWakilDekan(user) && user.role !== "super_admin") {
    throw new Error("Hanya Wakil Dekan yang dapat meminta balasan ulang.");
  }
  const suratId = str(formData.get("suratId"));
  const catatan = str(formData.get("catatan")) || "Mohon buatkan surat keluar balasan.";
  const surat = await loadSurat(suratId);
  if (!surat || surat.jenis_surat !== "masuk") throw new Error("Surat masuk tidak ditemukan.");
  if (!["kembali_tu", "selesai", "arsip"].includes(surat.status)) {
    throw new Error("Permintaan balasan ulang hanya untuk surat yang sudah kembali ke TU / selesai.");
  }

  const admin = createAdminClient();
  const now = new Date().toISOString();
  let { error } = await admin
    .from("surat")
    .update({ minta_balasan_at: now, status: "kembali_tu", current_holder_id: surat.created_by })
    .eq("id", suratId);
  if (error && /minta_balasan_at|schema cache/i.test(error.message)) {
    ({ error } = await admin
      .from("surat")
      .update({ status: "kembali_tu", current_holder_id: surat.created_by })
      .eq("id", suratId));
  }
  if (error) throw new Error(error.message);

  await logTracking({
    suratId,
    status: "kembali_tu",
    judul: "WD meminta surat keluar balasan lagi",
    keterangan: catatan,
    actorId: user.id,
    actorNama: user.name,
    isPublic: false,
  });

  const targets = uniqueIds(
    [surat.created_by],
    await userIdsByRoles(["super_admin", "admin_arsip"], user.id),
  ).filter((id) => id !== user.id);
  await notifyUsers(targets, {
    tipe: "tindak_lanjut_selesai",
    judul: "WD meminta balasan surat keluar",
    pesan: `${surat.nomor_surat}: ${catatan.slice(0, 160)}`,
    linkPath: `/surat/${suratId}`,
  });
  refreshAll(suratId);
}

/** TU melampirkan/mengganti berkas pada surat yang sudah dicatat. */
export async function unggahBerkasSuratAction(formData: FormData) {
  const user = await requireUser();
  if (!isTU(user)) throw new Error("Hanya Tata Usaha yang dapat mengunggah berkas.");
  const suratId = str(formData.get("suratId"));
  const file = formData.get("file");
  if (!(file instanceof File) || file.size <= 0) throw new Error("Pilih berkas PDF/JPG/PNG.");
  const surat = await loadSurat(suratId);
  if (!surat) throw new Error("Surat tidak ditemukan.");
  if (surat.is_signed) throw new Error("Surat sudah ditandatangani; berkas tidak bisa diganti.");

  const fileMeta = await storeFile("surat", file);
  const admin = createAdminClient();
  const { error } = await admin
    .from("surat")
    .update({
      file_arsip_key: fileMeta.key,
      file_arsip_mime: fileMeta.mime,
      file_arsip_size: fileMeta.size,
      file_arsip_checksum: fileMeta.checksum,
    })
    .eq("id", suratId);
  if (error) throw new Error(error.message);

  await logTracking({
    suratId,
    status: surat.status as SuratStatus,
    judul: "Berkas surat dilampirkan Tata Usaha",
    actorId: user.id,
    actorNama: user.name,
    isPublic: false,
  });
  refreshAll(suratId);
}
