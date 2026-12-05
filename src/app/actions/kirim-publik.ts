"use server";

import { storeCheckedFile } from "@/lib/storage";
import { inspectPublicSuratFile } from "@/lib/surat-upload";
import { notifyUsers } from "@/lib/notifications";
import { userIdsByRoles } from "@/lib/notify-targets";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateKodeTracking, logTracking } from "@/lib/tracking";
import { bersihkanPengirim } from "@/lib/pengirim-filter";
import { keperluanLabel, pemohonJenisLabel, usulkanArahDariTujuan } from "@/lib/kirim-meta";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";
import { assertBotGate } from "@/lib/bot-gate";

function str(value: FormDataEntryValue | null, max: number) {
  const text = String(value ?? "").replace(/[\0\r\n]/g, " ").trim();
  return text.slice(0, max);
}

/** Pemohon mengirim softfile lewat aplikasi. Masuk antrean TU, belum ke Dekan. */
export async function kirimSuratAplikasiAction(formData: FormData) {
  const file = formData.get("file");
  let pengirim: ReturnType<typeof bersihkanPengirim>;
  try {
    pengirim = bersihkanPengirim({
      nama: str(formData.get("nama"), 80),
      kontak: str(formData.get("kontak"), 80),
      asal: str(formData.get("asal"), 120),
      perihal: str(formData.get("perihal"), 200),
      jenis: str(formData.get("jenis"), 20),
      identitas: str(formData.get("identitas"), 40),
      prodi: str(formData.get("prodi"), 80),
      keperluan: str(formData.get("keperluan"), 30),
      ditujukanKe: str(formData.get("ditujukanKe"), 160),
      mengharapkanBalasan: String(formData.get("mengharapkanBalasan") ?? ""),
    });
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : "Data pengirim tidak valid.");
  }

  if (!(file instanceof File)) {
    throw new Error("Lampirkan softfile surat (PDF, JPG, atau PNG).");
  }

  const ip = await clientIp();
  assertRateLimit(`kirim:${ip}`, {
    limit: 6,
    windowMs: 10 * 60 * 1000,
    message: "Terlalu banyak kiriman dari jaringan ini. Coba lagi beberapa menit lagi.",
  });
  await assertBotGate(formData, "kirim");

  const checked = await inspectPublicSuratFile(file);
  const admin = createAdminClient();
  const { data: tu } = await admin
    .from("users")
    .select("id")
    .eq("role", "admin_arsip")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();
  if (!tu) throw new Error("Tata Usaha belum siap menerima surat.");

  const sejak = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from("surat")
    .select("id", { count: "exact", head: true })
    .eq("kanal", "aplikasi")
    .eq("pemohon_kontak", pengirim.kontak)
    .gte("created_at", sejak);
  if ((count ?? 0) >= 2) {
    throw new Error("Kontak ini baru saja mengirim surat. Tunggu sebelum mengirim lagi.");
  }

  const stored = await storeCheckedFile("surat", checked);
  const today = new Date();
  const tanggal = today.toISOString().slice(0, 10);
  const tahun = today.getFullYear();
  const nomor = `APP/${tahun}/${today.getTime().toString().slice(-6)}`;
  const kode = await generateKodeTracking("masuk", tahun);
  const arahUsulan = usulkanArahDariTujuan(pengirim.ditujukanKe) ?? "tu";
  const ringkasan = [
    pemohonJenisLabel(pengirim.jenis),
    pengirim.identitas ? `ID ${pengirim.identitas}` : null,
    pengirim.prodi ? `Prodi ${pengirim.prodi}` : null,
    keperluanLabel(pengirim.keperluan),
    `Ditujukan ke ${pengirim.ditujukanKe}`,
    pengirim.mengharapkanBalasan ? "Mengharapkan surat balasan" : "Tidak meminta surat balasan",
  ]
    .filter(Boolean)
    .join(" · ");

  const baris = {
    jenis_surat: "masuk" as const,
    nomor_surat: nomor,
    tahun_nomor: tahun,
    tanggal_surat: tanggal,
    tanggal_terima_kirim: tanggal,
    asal_tujuan: pengirim.asal,
    perihal: pengirim.perihal,
    ringkasan,
    kode_tracking: kode,
    kanal: "aplikasi",
    pemohon_nama: pengirim.nama,
    pemohon_kontak: pengirim.kontak,
    pemohon_jenis: pengirim.jenis,
    pemohon_identitas: pengirim.identitas,
    pemohon_prodi: pengirim.prodi,
    keperluan: pengirim.keperluan,
    ditujukan_ke: pengirim.ditujukanKe,
    mengharapkan_balasan: pengirim.mengharapkanBalasan,
    arah_arsip: arahUsulan,
    status: "menunggu_tu",
    current_holder_id: tu.id,
    created_by: tu.id,
    file_arsip_key: stored.key,
    file_arsip_mime: stored.mime,
    file_arsip_size: stored.size,
    file_arsip_checksum: stored.checksum,
  };

  let { data: surat, error } = await admin.from("surat").insert(baris).select("id").single();
  if (error && /mengharapkan_balasan|schema cache/i.test(error.message)) {
    const { mengharapkan_balasan: _drop, ...tanpaFlag } = baris;
    ({ data: surat, error } = await admin.from("surat").insert(tanpaFlag).select("id").single());
  }
  if (
    error &&
    /pemohon_jenis|pemohon_identitas|pemohon_prodi|keperluan|ditujukan_ke|schema cache/i.test(error.message)
  ) {
    const lama = {
      jenis_surat: baris.jenis_surat,
      nomor_surat: baris.nomor_surat,
      tahun_nomor: baris.tahun_nomor,
      tanggal_surat: baris.tanggal_surat,
      tanggal_terima_kirim: baris.tanggal_terima_kirim,
      asal_tujuan: baris.asal_tujuan,
      perihal: baris.perihal,
      ringkasan: baris.ringkasan,
      kode_tracking: baris.kode_tracking,
      kanal: baris.kanal,
      pemohon_nama: baris.pemohon_nama,
      pemohon_kontak: baris.pemohon_kontak,
      arah_arsip: baris.arah_arsip,
      status: baris.status,
      current_holder_id: baris.current_holder_id,
      created_by: baris.created_by,
      file_arsip_key: baris.file_arsip_key,
      file_arsip_mime: baris.file_arsip_mime,
      file_arsip_size: baris.file_arsip_size,
      file_arsip_checksum: baris.file_arsip_checksum,
    };
    ({ data: surat, error } = await admin.from("surat").insert(lama).select("id").single());
  }
  if (error || !surat) throw new Error(error?.message ?? "Gagal mengirim surat.");

  await logTracking({
    suratId: surat.id,
    status: "menunggu_tu",
    judul: "Softfile dikirim pemohon lewat aplikasi",
    keterangan: `${pengirim.nama} · ${pemohonJenisLabel(pengirim.jenis)} · ${kontakRingkas(pengirim.kontak)}${
      pengirim.mengharapkanBalasan ? " · mengharapkan surat balasan" : ""
    }. Kode ${kode}.`,
    actorNama: pengirim.nama,
  });

  const targets = await userIdsByRoles(["admin_arsip", "super_admin"]);
  await notifyUsers(targets, {
    tipe: "surat_aplikasi",
    judul: pengirim.mengharapkanBalasan
      ? "Softfile baru — mengharapkan surat balasan"
      : "Softfile baru dari aplikasi",
    pesan: `${pengirim.nama} (${pemohonJenisLabel(pengirim.jenis)} · ${keperluanLabel(pengirim.keperluan)}): ${pengirim.perihal}${
      pengirim.mengharapkanBalasan ? " — perlu surat balasan." : ""
    }`,
    linkPath: `/surat/${surat.id}`,
  });

  return { id: surat.id as string, kode };
}

function kontakRingkas(kontak: string) {
  return kontak;
}
