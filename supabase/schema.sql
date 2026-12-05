-- Jalankan di Supabase SQL Editor (project baru Manajemen FT)
-- Setelah ini: npm run db:seed

create extension if not exists "pgcrypto";

create type public.role as enum (
  'super_admin', 'admin_arsip', 'admin_kepegawaian', 'pegawai', 'pimpinan'
);
create type public.jenis_pegawai as enum ('dosen', 'tendik');
create type public.jabatan_struktural as enum ('dekan', 'wd1', 'wd2', 'wd3');
create type public.jenis_surat as enum ('masuk', 'keluar');
-- Status berjenjang:
--   Surat masuk : menunggu_tu (dari aplikasi) -> menunggu_dekan -> di_wd -> kembali_tu -> selesai/arsip
--   Surat keluar: draf -> verifikasi_wd -> (revisi) -> pengesahan_dekan -> terbit -> arsip
create type public.surat_status as enum (
  'menunggu_tu', 'valid_tu', 'menunggu_dekan', 'di_wd', 'kembali_tu',
  'draf', 'verifikasi_wd', 'revisi', 'pengesahan_dekan', 'terbit',
  'selesai', 'arsip', 'dibatalkan'
);
create type public.disposisi_status as enum (
  'belum', 'proses', 'diteruskan', 'selesai', 'dibatalkan'
);
create type public.kategori_aktivitas as enum (
  'pengajaran', 'penelitian', 'pengabdian', 'administrasi'
);
create type public.peran_aktivitas as enum ('ketua', 'anggota', 'pengampu', 'lainnya');
create type public.status_validasi as enum (
  'draft', 'menunggu', 'revisi', 'disetujui', 'dibatalkan'
);
create type public.semester_jenis as enum ('ganjil', 'genap', 'pendek');

create table public.prodi (
  id uuid primary key default gen_random_uuid(),
  kode_prodi text not null unique,
  nama_prodi text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tahun_akademik (
  id uuid primary key default gen_random_uuid(),
  kode text not null unique,
  tanggal_mulai date not null,
  tanggal_selesai date not null,
  is_aktif boolean not null default false
);

create table public.semester (
  id uuid primary key default gen_random_uuid(),
  tahun_akademik_id uuid not null references public.tahun_akademik(id),
  jenis public.semester_jenis not null,
  label text not null,
  is_aktif boolean not null default false
);

create table public.kategori_surat (
  id uuid primary key default gen_random_uuid(),
  kode text not null unique,
  nama text not null,
  deskripsi text,
  is_active boolean not null default true
);

-- Profil app; id = auth.users.id
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  nama text not null,
  email text not null unique,
  email_verified timestamptz,
  image text,
  nidn_nip text not null unique,
  role public.role not null,
  jenis_pegawai public.jenis_pegawai,
  jabatan_struktural public.jabatan_struktural,
  prodi_id uuid references public.prodi(id),
  is_kaprodi boolean not null default false,
  is_active boolean not null default true,
  paraf_mark text,
  ttd_qr_layout jsonb,
  paraf_layout jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.surat (
  id uuid primary key default gen_random_uuid(),
  jenis_surat public.jenis_surat not null,
  kategori_surat_id uuid references public.kategori_surat(id),
  nomor_surat text not null,
  tahun_nomor int not null,
  tanggal_surat date not null,
  tanggal_terima_kirim date not null,
  asal_tujuan text not null,
  perihal text not null,
  ringkasan text,
  butuh_disposisi boolean not null default false,
  -- Pelacakan publik (seperti resi): kode unik yang dibagikan ke pemohon
  kode_tracking text unique,
  -- hardcopy = scan kertas di TU, softfile = berkas digital TU, aplikasi = kiriman pemohon
  kanal text not null default 'softfile',
  pemohon_nama text,
  pemohon_kontak text,
  pemohon_jenis text,           -- mahasiswa | dosen | eksternal
  pemohon_identitas text,       -- NIM / NIP / NIDN
  pemohon_prodi text,
  keperluan text,               -- pengajuan | perizinan | undangan | keterangan | lainnya
  ditujukan_ke text,            -- teks bebas dari pemohon
  -- Pemohon / TU: surat masuk ini diharapkan berujung surat keluar balasan
  mengharapkan_balasan boolean not null default false,
  -- Alur berjenjang
  current_holder_id uuid references public.users(id),   -- pihak yang sedang menangani
  assigned_wd_id uuid references public.users(id),        -- WD yang ditunjuk Dekan / pemaraf
  catatan_revisi text,                                     -- catatan revisi terakhir (surat keluar)
  -- Surat keluar yang membalas surat masuk (opsional)
  balasan_dari_id uuid references public.surat(id),
  -- Berkas arsip asli
  file_arsip_key text,
  file_arsip_mime text,
  file_arsip_size int,
  file_arsip_checksum text,
  -- Dokumen bertanda tangan digital (disimpan di DB agar portable di serverless)
  is_signed boolean not null default false,
  signed_pdf_base64 text,
  signed_file_name text,
  signed_pdf_checksum text,
  -- Integritas isi saat TTD (hash teks kanonik + layout QR terakhir)
  isi_teks_hash text,
  isi_teks_canonical text,
  qr_layout jsonb,
  minta_balasan_at timestamptz,
  status public.surat_status not null default 'menunggu_dekan',
  created_by uuid not null references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (jenis_surat, tahun_nomor, nomor_surat)
);
create index surat_status_idx on public.surat(status);
create index surat_tanggal_idx on public.surat(tanggal_surat);
create index surat_holder_idx on public.surat(current_holder_id);
create index surat_kode_tracking_idx on public.surat(kode_tracking);

-- Jejak pelacakan surat (untuk halaman tracking publik + audit alur)
create table public.surat_tracking (
  id uuid primary key default gen_random_uuid(),
  surat_id uuid not null references public.surat(id) on delete cascade,
  status public.surat_status,
  judul text not null,
  keterangan text,
  actor_id uuid references public.users(id),
  actor_nama text,
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);
create index surat_tracking_surat_idx on public.surat_tracking(surat_id, created_at);

-- Tanda tangan / paraf elektronik + hash SHA-256 untuk verifikasi keabsahan
create table public.surat_signature (
  id uuid primary key default gen_random_uuid(),
  surat_id uuid not null references public.surat(id) on delete cascade,
  token text not null unique,                 -- dipakai pada QR -> /verifikasi/{token}
  tipe text not null,                         -- 'paraf' | 'tanda_tangan'
  penanda_user_id uuid not null references public.users(id),
  penanda_nama text not null,
  penanda_jabatan text not null,
  hash_sha256 text not null,                  -- hash dari isi dokumen + identitas penanda
  payload jsonb not null,
  paraf_image text,
  is_valid boolean not null default true,
  signed_at timestamptz not null default now()
);
create index surat_signature_surat_idx on public.surat_signature(surat_id);

-- Wadah template surat (dikelola Tata Usaha / Super Admin). Mereka dapat
-- mengunggah template milik sendiri (PDF/DOCX) dan/atau menyimpan teks badan surat.
create table public.template_surat (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  kode text,
  jenis_surat public.jenis_surat not null default 'keluar',
  kategori_surat_id uuid references public.kategori_surat(id),
  perihal_default text,
  konten text,
  file_name text,
  file_mime text,
  file_size int,
  file_base64 text,
  is_active boolean not null default true,
  created_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index template_surat_active_idx on public.template_surat(is_active);

alter table public.surat
  add column template_id uuid references public.template_surat(id),
  add column arah_arsip text not null default 'dekan';
create index surat_arah_idx on public.surat(arah_arsip);
create index surat_template_idx on public.surat(template_id);

create table public.disposisi (
  id uuid primary key default gen_random_uuid(),
  surat_id uuid not null references public.surat(id),
  parent_disposisi_id uuid references public.disposisi(id),
  depth int not null default 1,
  dari_user_id uuid not null references public.users(id),
  tujuan_user_id uuid not null references public.users(id),
  tujuan_jabatan text,
  catatan_disposisi text not null,
  batas_waktu date,
  status_tindak_lanjut public.disposisi_status not null default 'belum',
  catatan_tindak_lanjut text,
  selesai_at timestamptz,
  created_at timestamptz not null default now()
);
create index disposisi_tujuan_status_idx on public.disposisi(tujuan_user_id, status_tindak_lanjut);

create table public.aktivitas_pegawai (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  prodi_id uuid not null references public.prodi(id),
  kategori public.kategori_aktivitas not null,
  judul_kegiatan text not null,
  tanggal_kegiatan date not null,
  semester_id uuid references public.semester(id),
  peran public.peran_aktivitas not null,
  deskripsi text,
  bukti_file_key text,
  bukti_file_mime text,
  bukti_file_size int,
  bukti_url text,
  status_validasi public.status_validasi not null default 'draft',
  catatan_validator text,
  divalidasi_oleh uuid references public.users(id),
  divalidasi_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index aktivitas_prodi_status_idx on public.aktivitas_pegawai(prodi_id, status_validasi);

create table public.aktivitas_validasi_log (
  id uuid primary key default gen_random_uuid(),
  aktivitas_id uuid not null references public.aktivitas_pegawai(id) on delete cascade,
  dari_status public.status_validasi not null,
  ke_status public.status_validasi not null,
  validator_id uuid references public.users(id),
  catatan text,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  tipe text not null,
  judul text not null,
  pesan text not null,
  link_path text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_read_idx on public.notifications(user_id, read_at);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.users(id),
  aksi text not null,
  entitas text not null,
  entitas_id text,
  sebelum jsonb,
  sesudah jsonb,
  alasan text,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);

-- Passkey WebAuthn milik pejabat (kunci privat tetap di perangkat mereka)
create table public.webauthn_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  credential_id text not null unique,
  public_key text not null,
  counter bigint not null default 0,
  transports text[],
  device_name text,
  created_at timestamptz not null default now()
);
create index webauthn_user_idx on public.webauthn_credentials(user_id);

create table public.system_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id)
);

-- RLS: app server pakai service role untuk data; anon/authenticated baca profil sendiri
alter table public.users enable row level security;
alter table public.prodi enable row level security;
alter table public.tahun_akademik enable row level security;
alter table public.semester enable row level security;
alter table public.kategori_surat enable row level security;
alter table public.surat enable row level security;
alter table public.surat_tracking enable row level security;
alter table public.surat_signature enable row level security;
alter table public.template_surat enable row level security;
alter table public.disposisi enable row level security;
alter table public.aktivitas_pegawai enable row level security;
alter table public.aktivitas_validasi_log enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.audit_logs enable row level security;
alter table public.webauthn_credentials enable row level security;
alter table public.system_settings enable row level security;

create policy "users_select_own" on public.users for select to authenticated
  using (id = auth.uid());
create policy "notifications_own" on public.notifications for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Setelah reset schema, role aplikasi tidak otomatis punya hak atas tabel baru.
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant select on public.prodi, public.kategori_surat, public.tahun_akademik, public.semester to anon;

-- Service role bypasses RLS (dipakai server actions setelah cek sesi)
