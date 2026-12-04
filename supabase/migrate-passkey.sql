-- Jalankan di SQL Editor jika database SUDAH memakai schema lama
-- (tanpa drop). Abaikan error "already exists".

alter table public.audit_logs add column if not exists ip text;
alter table public.audit_logs add column if not exists user_agent text;
alter table public.users add column if not exists paraf_mark text;
alter table public.surat_signature add column if not exists paraf_image text;

alter type public.surat_status add value if not exists 'menunggu_tu';
alter type public.surat_status add value if not exists 'valid_tu';
alter table public.surat add column if not exists kanal text not null default 'softfile';
alter table public.surat add column if not exists pemohon_nama text;
alter table public.surat add column if not exists pemohon_kontak text;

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
create index if not exists webauthn_user_idx on public.webauthn_credentials(user_id);
alter table public.webauthn_credentials enable row level security;
