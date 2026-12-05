-- Flag surat masuk dari /kirim: pengirim mengharapkan surat balasan resmi.
alter table public.surat add column if not exists mengharapkan_balasan boolean not null default false;
