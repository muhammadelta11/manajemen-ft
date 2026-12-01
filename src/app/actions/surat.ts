"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireUser } from "@/lib/session";
import { isDekan, isTU, isWakilDekan } from "@/lib/rbac";
import { storeFile } from "@/lib/storage";
import { notifyUser, notifyUsers } from "@/lib/notifications";
import { uniqueIds, userIdsByRoles } from "@/lib/notify-targets";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateKodeTracking, logTracking } from "@/lib/tracking";
import { getDekan, getUserBrief, jabatanLabel } from "@/lib/persuratan-roles";
import {
  computeSignatureHash,
  newSignatureToken,
  renderPengesahanPdf,
  type SignPayload,
  type SignatureLine,
} from "@/lib/sign";
import type { SuratRow, SuratSignatureRow } from "@/lib/types";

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
  revalidatePath(`/surat/${suratId}`);
  revalidatePath("/disposisi");
  revalidatePath("/dashboard");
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
  const tanggalSurat = str(formData.get("tanggalSurat"));
  const tanggalTerimaKirim = str(formData.get("tanggalTerimaKirim"));

  if (!nomorSurat || !perihal || !asalTujuan || !tanggalSurat) {
    throw new Error("Nomor, perihal, asal/tujuan, dan tanggal wajib diisi.");
  }

  const tahunNomor = new Date(tanggalSurat).getFullYear();
  let fileMeta: Awaited<ReturnType<typeof storeFile>> | null = null;
  const file = formData.get("file");
  if (file instanceof File && file.size > 0) {
    fileMeta = await storeFile("surat", file);
  }

  const kodeTracking = await generateKodeTracking(jenisSurat, tahunNomor);
  const admin = createAdminClient();

  let status: SuratRow["status"];
  let holderId: string | null = null;

  if (jenisSurat === "masuk") {
    const dekan = await getDekan();
    status = "menunggu_dekan";
    holderId = dekan?.id ?? null;
  } else {
    status = "draf";
    holderId = user.id;
  }

  const { data: surat, error } = await admin
    .from("surat")
    .insert({
      jenis_surat: jenisSurat,
      kategori_surat_id: kategoriSuratId,
      nomor_surat: nomorSurat,
      tahun_nomor: tahunNomor,
      tanggal_surat: tanggalSurat,
      tanggal_terima_kirim: tanggalTerimaKirim || tanggalSurat,
      asal_tujuan: asalTujuan,
      perihal,
      ringkasan,
      kode_tracking: kodeTracking,
      current_holder_id: holderId,
      status,
      created_by: user.id,
      file_arsip_key: fileMeta?.key ?? null,
      file_arsip_mime: fileMeta?.mime ?? null,
      file_arsip_size: fileMeta?.size ?? null,
      file_arsip_checksum: fileMeta?.checksum ?? null,
    })
    .select("id")
    .single();

  if (error || !surat) throw new Error(error?.message ?? "Gagal menyimpan surat.");

  const label = `${nomorSurat} — ${perihal}`;

  if (jenisSurat === "masuk") {
    await logTracking({
      suratId: surat.id,
      status: "menunggu_dekan",
      judul: "Surat diterima & diregistrasi Tata Usaha",
      keterangan: `Kode pelacakan ${kodeTracking} diterbitkan.`,
      actorId: user.id,
      actorNama: user.name,
    });
    const dekan = await getDekan();
    const targets = uniqueIds(
      dekan ? [dekan.id] : [],
      await userIdsByRoles(["super_admin"], user.id),
    );
    await notifyUsers(targets, {
      tipe: "surat_menunggu_dekan",
      judul: "Surat masuk menunggu disposisi",
      pesan: label,
      linkPath: `/surat/${surat.id}`,
    });
  } else {
    await logTracking({
      suratId: surat.id,
      status: "draf",
      judul: "Draf surat keluar dibuat Tata Usaha",
      keterangan: `Kode pelacakan ${kodeTracking} diterbitkan.`,
      actorId: user.id,
      actorNama: user.name,
    });
  }

  refreshAll(surat.id);
  return surat.id as string;
}

/* ─────────────────────── Surat Masuk: Dekan → WD → TU ─────────────────── */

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
    .update({ status: "di_wd", assigned_wd_id: wdUserId, current_holder_id: wdUserId })
    .eq("id", suratId);

  await logTracking({
    suratId,
    status: "di_wd",
    judul: `Didisposisikan ke ${jabatanLabel(wd?.jabatan_struktural)}`,
    keterangan: catatan,
    actorId: user.id,
    actorNama: user.name,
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
  ]);

  refreshAll(suratId);
}

export async function tindakLanjutWdAction(formData: FormData) {
  const user = await requireUser();
  const suratId = str(formData.get("suratId"));
  const catatan = str(formData.get("catatan"));
  if (!suratId || !catatan) throw new Error("Catatan tindak lanjut wajib diisi.");

  const surat = await loadSurat(suratId);
  if (!surat || surat.status !== "di_wd") throw new Error("Surat tidak dalam tahap tindak lanjut WD.");
  if (!isWakilDekan(user) || (surat.assigned_wd_id !== user.id && user.role !== "super_admin")) {
    throw new Error("Hanya Wakil Dekan yang ditunjuk yang dapat menindaklanjuti.");
  }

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

  await admin
    .from("surat")
    .update({ status: "kembali_tu", current_holder_id: surat.created_by })
    .eq("id", suratId);

  await logTracking({
    suratId,
    status: "kembali_tu",
    judul: "Tindak lanjut Wakil Dekan selesai",
    keterangan: catatan,
    actorId: user.id,
    actorNama: user.name,
  });

  const dekan = await getDekan();
  const targets = uniqueIds(
    [surat.created_by],
    dekan ? [dekan.id] : [],
    await userIdsByRoles(["super_admin"], user.id),
  ).filter((id) => id !== user.id);
  await notifyUsers(targets, {
    tipe: "tindak_lanjut_selesai",
    judul: "Tindak lanjut WD selesai — perlu finalisasi TU",
    pesan: `${surat.nomor_surat} — ${surat.perihal}`,
    linkPath: `/surat/${suratId}`,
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
  };

  const admin = createAdminClient();
  await admin.from("surat_signature").insert({
    surat_id: suratId,
    token: newSignatureToken(),
    tipe: "paraf",
    penanda_user_id: user.id,
    penanda_nama: user.name,
    penanda_jabatan: jabatanLabel(me?.jabatan_struktural),
    hash_sha256: computeSignatureHash(payload),
    payload,
    signed_at: signedAt,
  });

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

  const targets = uniqueIds(
    dekan ? [dekan.id] : [],
    [surat.created_by],
    await userIdsByRoles(["super_admin"], user.id),
  ).filter((id) => id !== user.id);
  await notifyUsers(targets, {
    tipe: "surat_pengesahan",
    judul: "Surat keluar menunggu pengesahan Dekan",
    pesan: `${surat.nomor_surat} — ${surat.perihal}`,
    linkPath: `/surat/${suratId}`,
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

  // Kumpulkan semua paraf + TTD untuk lembar pengesahan
  const { data: sigs } = await admin
    .from("surat_signature")
    .select("*")
    .eq("surat_id", suratId)
    .order("signed_at", { ascending: true });

  const lines: SignatureLine[] = (sigs as SuratSignatureRow[] | null ?? []).map((s) => ({
    nama: s.penanda_nama,
    jabatan: s.penanda_jabatan,
    tipe: s.tipe,
    hash: s.hash_sha256,
    token: s.token,
    signed_at: s.signed_at,
  }));

  const verifyUrl = `${await baseUrl()}/verifikasi/${token}`;
  const pdf = await renderPengesahanPdf({
    surat: suratPayload(surat),
    signatures: lines,
    verifyUrl,
  });

  await admin
    .from("surat")
    .update({
      status: "terbit",
      current_holder_id: surat.created_by,
      is_signed: true,
      signed_pdf_base64: pdf.toString("base64"),
      signed_file_name: `pengesahan-${surat.nomor_surat.replace(/[^a-zA-Z0-9]/g, "_")}.pdf`,
    })
    .eq("id", suratId);

  await logTracking({
    suratId,
    status: "terbit",
    judul: "Disahkan & ditandatangani Dekan secara digital",
    keterangan: "Dokumen dibubuhi QR verifikasi & hash SHA-256.",
    actorId: user.id,
    actorNama: user.name,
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
