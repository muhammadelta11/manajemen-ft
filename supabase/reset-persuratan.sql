-- Reset data persuratan saja (siap uji ulang).
-- TIDAK menghapus: users, auth, kategori, templat, prodi, passkey, master lain.
-- Jalankan di Supabase SQL Editor, atau: npm run db:reset-persuratan

begin;

-- Putuskan self-reference surat balasan
update public.surat set balasan_dari_id = null where balasan_dari_id is not null;

-- Disposisi tidak cascade-delete dari surat
delete from public.disposisi;

-- Jejak & tanda tangan (juga cascade jika surat dihapus)
delete from public.surat_tracking;
delete from public.surat_signature;

-- Semua surat
delete from public.surat;

-- Notifikasi & audit terkait persuratan
delete from public.notifications
where tipe like '%surat%'
   or tipe like '%disposisi%'
   or tipe like '%ttd%'
   or tipe like '%paraf%'
   or tipe like '%balasan%'
   or link_path like '/surat%';

delete from public.audit_logs
where entitas in ('surat', 'disposisi', 'surat_signature', 'surat_tracking')
   or aksi like '%surat%'
   or aksi like '%disposisi%'
   or aksi like '%ttd%'
   or aksi like '%paraf%';

commit;
