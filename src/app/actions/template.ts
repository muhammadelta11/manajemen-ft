"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { isTU } from "@/lib/rbac";
import { createAdminClient } from "@/lib/supabase/admin";

const ALLOWED = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const MAX = 5 * 1024 * 1024;

function str(v: FormDataEntryValue | null) {
  return String(v ?? "").trim();
}

export async function createTemplateAction(formData: FormData) {
  const user = await requireUser();
  if (!isTU(user)) throw new Error("Hanya Tata Usaha/Super Admin yang dapat mengelola template.");

  const nama = str(formData.get("nama"));
  if (!nama) throw new Error("Nama template wajib diisi.");

  const kode = str(formData.get("kode")) || null;
  const jenisSurat = (str(formData.get("jenisSurat")) || "keluar") as "masuk" | "keluar";
  const kategoriSuratId = str(formData.get("kategoriSuratId")) || null;
  const perihalDefault = str(formData.get("perihalDefault")) || null;
  const konten = str(formData.get("konten")) || null;

  let fileName: string | null = null;
  let fileMime: string | null = null;
  let fileSize: number | null = null;
  let fileBase64: string | null = null;

  const file = formData.get("file");
  if (file instanceof File && file.size > 0) {
    if (!ALLOWED.has(file.type)) throw new Error("Template harus PDF atau Word (DOC/DOCX).");
    if (file.size > MAX) throw new Error("Ukuran template melebihi 5 MB.");
    const buf = Buffer.from(await file.arrayBuffer());
    fileName = file.name;
    fileMime = file.type;
    fileSize = buf.length;
    fileBase64 = buf.toString("base64");
  }

  const admin = createAdminClient();
  const { error } = await admin.from("template_surat").insert({
    nama,
    kode,
    jenis_surat: jenisSurat,
    kategori_surat_id: kategoriSuratId,
    perihal_default: perihalDefault,
    konten,
    file_name: fileName,
    file_mime: fileMime,
    file_size: fileSize,
    file_base64: fileBase64,
    created_by: user.id,
  });
  if (error) throw new Error(error.message);

  revalidatePath("/template");
  revalidatePath("/surat/baru");
}

export async function toggleTemplateAction(formData: FormData) {
  const user = await requireUser();
  if (!isTU(user)) throw new Error("Tidak diizinkan.");

  const id = str(formData.get("id"));
  const next = str(formData.get("isActive")) === "true";
  const admin = createAdminClient();
  await admin.from("template_surat").update({ is_active: next }).eq("id", id);
  revalidatePath("/template");
  revalidatePath("/surat/baru");
}

export async function deleteTemplateAction(formData: FormData) {
  const user = await requireUser();
  if (!isTU(user)) throw new Error("Tidak diizinkan.");

  const id = str(formData.get("id"));
  const admin = createAdminClient();
  await admin.from("template_surat").delete().eq("id", id);
  revalidatePath("/template");
  revalidatePath("/surat/baru");
}
