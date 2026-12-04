import type { AppRole } from "@/lib/roles";

export type UserRow = {
  id: string;
  nama: string;
  email: string;
  nidn_nip: string;
  role: AppRole;
  jenis_pegawai: "dosen" | "tendik" | null;
  jabatan_struktural: "dekan" | "wd1" | "wd2" | "wd3" | null;
  prodi_id: string | null;
  is_kaprodi: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type SuratRow = {
  id: string;
  jenis_surat: "masuk" | "keluar";
  kategori_surat_id: string | null;
  nomor_surat: string;
  tahun_nomor: number;
  tanggal_surat: string;
  tanggal_terima_kirim: string;
  asal_tujuan: string;
  perihal: string;
  ringkasan: string | null;
  butuh_disposisi: boolean;
  kode_tracking: string | null;
  kanal: "hardcopy" | "softfile" | "aplikasi";
  template_id: string | null;
  arah_arsip: string;
  pemohon_nama: string | null;
  pemohon_kontak: string | null;
  pemohon_jenis: string | null;
  pemohon_identitas: string | null;
  pemohon_prodi: string | null;
  keperluan: string | null;
  ditujukan_ke: string | null;
  current_holder_id: string | null;
  assigned_wd_id: string | null;
  catatan_revisi: string | null;
  balasan_dari_id: string | null;
  file_arsip_key: string | null;
  file_arsip_mime: string | null;
  file_arsip_size: number | null;
  file_arsip_checksum: string | null;
  is_signed: boolean;
  signed_pdf_base64: string | null;
  signed_file_name: string | null;
  isi_teks_hash: string | null;
  isi_teks_canonical: string | null;
  qr_layout: unknown | null;
  minta_balasan_at: string | null;
  status: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type SuratTrackingRow = {
  id: string;
  surat_id: string;
  status: string | null;
  judul: string;
  keterangan: string | null;
  actor_id: string | null;
  actor_nama: string | null;
  is_public: boolean;
  created_at: string;
};

export type SuratSignatureRow = {
  id: string;
  surat_id: string;
  token: string;
  tipe: "paraf" | "tanda_tangan";
  penanda_user_id: string;
  penanda_nama: string;
  penanda_jabatan: string;
  hash_sha256: string;
  payload: unknown;
  paraf_image: string | null;
  is_valid: boolean;
  signed_at: string;
};

export type DisposisiRow = {
  id: string;
  surat_id: string;
  parent_disposisi_id: string | null;
  depth: number;
  dari_user_id: string;
  tujuan_user_id: string;
  tujuan_jabatan: string | null;
  catatan_disposisi: string;
  batas_waktu: string | null;
  status_tindak_lanjut: string;
  catatan_tindak_lanjut: string | null;
  selesai_at: string | null;
  created_at: string;
};

export type TemplateSuratRow = {
  id: string;
  nama: string;
  kode: string | null;
  jenis_surat: "masuk" | "keluar";
  kategori_surat_id: string | null;
  perihal_default: string | null;
  konten: string | null;
  file_name: string | null;
  file_mime: string | null;
  file_size: number | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type AktivitasRow = {
  id: string;
  user_id: string;
  prodi_id: string;
  kategori: string;
  judul_kegiatan: string;
  tanggal_kegiatan: string;
  semester_id: string | null;
  peran: string;
  deskripsi: string | null;
  bukti_file_key: string | null;
  bukti_file_mime: string | null;
  bukti_file_size: number | null;
  bukti_url: string | null;
  status_validasi: string;
  catatan_validator: string | null;
  divalidasi_oleh: string | null;
  divalidasi_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  tipe: string;
  judul: string;
  pesan: string;
  link_path: string | null;
  read_at: string | null;
  created_at: string;
};
