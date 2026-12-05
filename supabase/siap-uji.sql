-- Jalankan di Supabase SQL Editor sebelum uji coba.
-- Menambah kolom alur baru DAN mengembalikan izin tabel setelah reset schema.

alter type public.surat_status add value if not exists 'menunggu_tu';
alter type public.surat_status add value if not exists 'valid_tu';
alter table public.surat add column if not exists kanal text not null default 'softfile';
alter table public.surat add column if not exists pemohon_nama text;
alter table public.surat add column if not exists pemohon_kontak text;
alter table public.users add column if not exists paraf_mark text;
alter table public.surat_signature add column if not exists paraf_image text;
alter table public.audit_logs add column if not exists ip text;
alter table public.audit_logs add column if not exists user_agent text;

create table if not exists public.webauthn_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  credential_id text not null unique,
  public_key text not null,
  counter bigint not null default 0,
  transports text[],
  device_name text,
  created_at timestamptz not null default now()
);
alter table public.webauthn_credentials enable row level security;

create table if not exists public.template_surat (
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
alter table public.template_surat enable row level security;

alter table public.surat add column if not exists template_id uuid references public.template_surat(id);
alter table public.surat add column if not exists arah_arsip text not null default 'dekan';
alter table public.surat add column if not exists pemohon_jenis text;
alter table public.surat add column if not exists pemohon_identitas text;
alter table public.surat add column if not exists pemohon_prodi text;
alter table public.surat add column if not exists keperluan text;
alter table public.surat add column if not exists ditujukan_ke text;
alter table public.surat add column if not exists balasan_dari_id uuid references public.surat(id);
alter table public.surat add column if not exists isi_teks_hash text;
alter table public.surat add column if not exists isi_teks_canonical text;
alter table public.surat add column if not exists qr_layout jsonb;
alter table public.surat add column if not exists minta_balasan_at timestamptz;
alter table public.surat add column if not exists mengharapkan_balasan boolean not null default false;
alter table public.surat add column if not exists signed_pdf_checksum text;
alter table public.users add column if not exists ttd_qr_layout jsonb;
alter table public.users add column if not exists paraf_layout jsonb;

-- Backfill: jika sudah ada balasan, tandai permintaan sudah terpakai; jika belum, izinkan 1x
update public.surat s
set minta_balasan_at = coalesce(
  s.minta_balasan_at,
  (select max(b.created_at) from public.surat b where b.balasan_dari_id = s.id and b.deleted_at is null),
  s.updated_at,
  s.created_at
)
where s.jenis_surat = 'masuk'
  and s.status in ('kembali_tu', 'selesai')
  and s.minta_balasan_at is null;

grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
