-- RESET total skema publik (hapus semua tabel/enum lama Manajemen FT).
-- Jalankan di Supabase SQL Editor HANYA saat ingin membangun ulang dari nol.
-- Catatan: akun login di skema "auth" TIDAK terhapus — profil akan di-seed ulang
-- lewat `npm run db:seed` (upsert berdasarkan email).

drop schema public cascade;
create schema public;

grant usage on schema public to anon, authenticated, service_role;
grant all on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;

-- Setelah ini, jalankan isi supabase/schema.sql, lalu: npm run db:seed
