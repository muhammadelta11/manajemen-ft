"use server";

import * as XLSX from "xlsx";
import { requireUser } from "@/lib/session";
import { canManageSurat, canViewKepegawaian } from "@/lib/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { statusLabel } from "@/lib/surat-flow";
import { buildTablePdf } from "@/lib/report-pdf";

export type ExportResult = { filename: string; base64: string; mime: string };

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const PDF_MIME = "application/pdf";

function toXlsx(sheet: string, data: Record<string, string>[]): string {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(data);
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  return (XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer).toString("base64");
}

/* ───────────────────────────── Buku Agenda Surat ───────────────────────── */

async function fetchAgenda(from: string, to: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("surat")
    .select("jenis_surat, nomor_surat, kode_tracking, tanggal_surat, asal_tujuan, perihal, status")
    .is("deleted_at", null)
    .gte("tanggal_surat", from)
    .lte("tanggal_surat", to)
    .order("tanggal_surat", { ascending: true });
  return data ?? [];
}

export async function exportAgendaExcelAction(from: string, to: string): Promise<ExportResult> {
  const user = await requireUser();
  if (!canManageSurat(user.role) && user.role !== "pimpinan") throw new Error("Tidak diizinkan.");

  const rows = await fetchAgenda(from, to);
  const data = rows.map((s, i) => ({
    No: String(i + 1),
    Kode: s.kode_tracking ?? "",
    Jenis: s.jenis_surat,
    Nomor: s.nomor_surat,
    Tanggal: String(s.tanggal_surat).slice(0, 10),
    "Asal/Tujuan": s.asal_tujuan,
    Perihal: s.perihal,
    Status: statusLabel(s.status),
  }));

  return {
    filename: `buku-agenda-${from}_${to}.xlsx`,
    base64: toXlsx("Agenda", data),
    mime: XLSX_MIME,
  };
}

export async function exportAgendaPdfAction(from: string, to: string): Promise<ExportResult> {
  const user = await requireUser();
  if (!canManageSurat(user.role) && user.role !== "pimpinan") throw new Error("Tidak diizinkan.");

  const rows = await fetchAgenda(from, to);
  const pdf = await buildTablePdf({
    title: "Buku Agenda Surat",
    subtitle: `Periode ${from} s/d ${to}`,
    columns: [
      { header: "No", width: 6 },
      { header: "Kode", width: 20 },
      { header: "Jenis", width: 12 },
      { header: "Nomor", width: 24 },
      { header: "Tanggal", width: 16 },
      { header: "Asal/Tujuan", width: 30 },
      { header: "Perihal", width: 44 },
      { header: "Status", width: 26 },
    ],
    rows: rows.map((s, i) => [
      String(i + 1),
      s.kode_tracking ?? "",
      s.jenis_surat,
      s.nomor_surat,
      String(s.tanggal_surat).slice(0, 10),
      s.asal_tujuan,
      s.perihal,
      statusLabel(s.status),
    ]),
  });

  return {
    filename: `buku-agenda-${from}_${to}.pdf`,
    base64: pdf.toString("base64"),
    mime: PDF_MIME,
  };
}

/* ─────────────────────────── Rekap Aktivitas Tridarma ──────────────────── */

async function fetchAktivitas(from: string, to: string, onlyUserId?: string) {
  const admin = createAdminClient();
  let query = admin
    .from("aktivitas_pegawai")
    .select("*, users:user_id(nama), prodi:prodi_id(nama_prodi)")
    .is("deleted_at", null)
    .gte("tanggal_kegiatan", from)
    .lte("tanggal_kegiatan", to)
    .order("tanggal_kegiatan", { ascending: true });
  if (onlyUserId) query = query.eq("user_id", onlyUserId);
  const { data } = await query;
  return data ?? [];
}

export async function exportAktivitasExcelAction(from: string, to: string): Promise<ExportResult> {
  const user = await requireUser();
  if (!canViewKepegawaian(user.role)) throw new Error("Tidak diizinkan.");

  const rows = await fetchAktivitas(from, to, user.role === "pegawai" ? user.id : undefined);
  const data = rows.map((a, i) => ({
    No: String(i + 1),
    Pegawai: (a.users as { nama?: string } | null)?.nama ?? "",
    Prodi: (a.prodi as { nama_prodi?: string } | null)?.nama_prodi ?? "",
    Kategori: a.kategori,
    Judul: a.judul_kegiatan,
    Tanggal: String(a.tanggal_kegiatan).slice(0, 10),
    Peran: a.peran,
    Status: a.status_validasi,
  }));

  return {
    filename: `rekap-aktivitas-${from}_${to}.xlsx`,
    base64: toXlsx("Aktivitas", data),
    mime: XLSX_MIME,
  };
}

export async function exportAktivitasPdfAction(from: string, to: string): Promise<ExportResult> {
  const user = await requireUser();
  if (!canViewKepegawaian(user.role)) throw new Error("Tidak diizinkan.");

  const rows = await fetchAktivitas(from, to, user.role === "pegawai" ? user.id : undefined);
  const pdf = await buildTablePdf({
    title: "Rekap Aktivitas Tridarma",
    subtitle: `Periode ${from} s/d ${to}`,
    columns: [
      { header: "No", width: 6 },
      { header: "Pegawai", width: 28 },
      { header: "Prodi", width: 22 },
      { header: "Kategori", width: 20 },
      { header: "Judul Kegiatan", width: 46 },
      { header: "Tanggal", width: 16 },
      { header: "Peran", width: 16 },
      { header: "Status", width: 18 },
    ],
    rows: rows.map((a, i) => [
      String(i + 1),
      (a.users as { nama?: string } | null)?.nama ?? "",
      (a.prodi as { nama_prodi?: string } | null)?.nama_prodi ?? "",
      a.kategori,
      a.judul_kegiatan,
      String(a.tanggal_kegiatan).slice(0, 10),
      a.peran,
      a.status_validasi,
    ]),
  });

  return {
    filename: `rekap-aktivitas-${from}_${to}.pdf`,
    base64: pdf.toString("base64"),
    mime: PDF_MIME,
  };
}
