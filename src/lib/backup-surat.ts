import * as XLSX from "xlsx";
import JSZip from "jszip";
import { createAdminClient } from "@/lib/supabase/admin";
import { readStoredFile } from "@/lib/storage";
import { statusLabel } from "@/lib/surat-flow";

export type BackupMonth = { tahun: number; bulan: number };

export function monthRange({ tahun, bulan }: BackupMonth) {
  const from = `${tahun}-${String(bulan).padStart(2, "0")}-01`;
  const last = new Date(tahun, bulan, 0).getDate();
  const to = `${tahun}-${String(bulan).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  return { from, to, label: `${tahun}-${String(bulan).padStart(2, "0")}` };
}

export type BackupSuratRow = {
  id: string;
  jenis_surat: string;
  nomor_surat: string;
  kode_tracking: string | null;
  tanggal_surat: string;
  asal_tujuan: string;
  perihal: string;
  status: string;
  kanal: string | null;
  file_arsip_key: string | null;
  file_arsip_mime: string | null;
  file_arsip_size: number | null;
  is_signed: boolean;
  signed_pdf_base64: string | null;
  signed_file_name: string | null;
};

export async function listSuratBulanan(month: BackupMonth) {
  const { from, to } = monthRange(month);
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("surat")
    .select(
      "id, jenis_surat, nomor_surat, kode_tracking, tanggal_surat, asal_tujuan, perihal, status, kanal, file_arsip_key, file_arsip_mime, file_arsip_size, is_signed, signed_pdf_base64, signed_file_name",
    )
    .is("deleted_at", null)
    .gte("tanggal_surat", from)
    .lte("tanggal_surat", to)
    .order("tanggal_surat", { ascending: true })
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []) as BackupSuratRow[];
}

export async function summarizeBackup(month: BackupMonth) {
  const rows = await listSuratBulanan(month);
  const denganBerkas = rows.filter((r) => r.file_arsip_key || r.signed_pdf_base64);
  const bytes = rows.reduce((n, r) => n + (r.file_arsip_size ?? 0), 0);
  return {
    ...monthRange(month),
    total: rows.length,
    denganBerkas: denganBerkas.length,
    tanpaBerkas: rows.length - denganBerkas.length,
    perkiraanMb: Math.round((bytes / (1024 * 1024)) * 10) / 10,
    rows,
  };
}

function safeName(input: string, fallback: string) {
  const cleaned = input.replace(/[^\w\s.-]/g, "").replace(/\s+/g, "_").slice(0, 60);
  return cleaned || fallback;
}

function extFromMime(mime: string | null | undefined) {
  if (mime?.includes("png")) return "png";
  if (mime?.includes("jpeg") || mime?.includes("jpg")) return "jpg";
  return "pdf";
}

/** Bangun ZIP: indeks.xlsx + folder berkas/ + bertanda/ */
export async function buildBackupZip(month: BackupMonth) {
  const summary = await summarizeBackup(month);
  const zip = new JSZip();

  const indeks = summary.rows.map((s, i) => ({
    No: i + 1,
    Kode: s.kode_tracking ?? "",
    Jenis: s.jenis_surat,
    Nomor: s.nomor_surat,
    Tanggal: String(s.tanggal_surat).slice(0, 10),
    "Asal/Tujuan": s.asal_tujuan,
    Perihal: s.perihal,
    Status: statusLabel(s.status),
    Kanal: s.kanal ?? "",
    "Ada berkas": s.file_arsip_key ? "ya" : "tidak",
    "Ada TTD": s.is_signed ? "ya" : "tidak",
    "Ukuran (byte)": s.file_arsip_size ?? 0,
    ID: s.id,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(indeks), "Indeks");
  const xlsx = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  zip.file(`indeks-surat-${summary.label}.xlsx`, xlsx);

  const bacaMe = zip.folder("BACA_SAYA");
  bacaMe?.file(
    "petunjuk.txt",
    [
      `Backup surat Manajemen FT — ${summary.label}`,
      `Jumlah surat: ${summary.total}`,
      `Dengan berkas: ${summary.denganBerkas}`,
      "",
      "Isi arsip:",
      "- indeks-surat-….xlsx = daftar metadata",
      "- berkas/ = PDF/foto asli",
      "- bertanda/ = PDF bertanda tangan (jika ada)",
      "",
      "Simpan ZIP ini di drive fakultas / disk eksternal.",
      "Setelah yakin backup aman, gunakan tombol 'Lepas berkas dari storage'",
      "di aplikasi untuk menghemat kuota Supabase.",
    ].join("\n"),
  );

  const folderBerkas = zip.folder("berkas");
  const folderBertanda = zip.folder("bertanda");

  for (const s of summary.rows) {
    const base = `${String(s.tanggal_surat).slice(0, 10)}_${safeName(s.kode_tracking || s.nomor_surat, s.id.slice(0, 8))}_${safeName(s.perihal, "surat")}`;

    if (s.file_arsip_key) {
      try {
        const buf = await readStoredFile(s.file_arsip_key);
        folderBerkas?.file(`${base}.${extFromMime(s.file_arsip_mime)}`, buf);
      } catch {
        folderBerkas?.file(`${base}.GAGAL_DIBACA.txt`, `Berkas tidak terbaca: ${s.file_arsip_key}`);
      }
    }

    if (s.signed_pdf_base64) {
      const buf = Buffer.from(s.signed_pdf_base64, "base64");
      const name = safeName(s.signed_file_name?.replace(/\.pdf$/i, "") || `bertanda-${s.nomor_surat}`, "bertanda");
      folderBertanda?.file(`${base}_${name}.pdf`, buf);
    }
  }

  const bytes = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return {
    filename: `backup-surat-${summary.label}.zip`,
    bytes,
    summary: {
      total: summary.total,
      denganBerkas: summary.denganBerkas,
      label: summary.label,
    },
  };
}
