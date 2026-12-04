/**
 * Hapus data persuratan untuk uji ulang.
 * Mempertahankan users, kategori, templat, passkey, dan master lain.
 *
 * Usage: npm run db:reset-persuratan
 */
import { createClient } from "@supabase/supabase-js";
import { rm } from "fs/promises";
import path from "path";
import {
  S3Client,
  ListObjectsV2Command,
  DeleteObjectsCommand,
} from "@aws-sdk/client-s3";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SECRET_KEY di .env.local");
  process.exit(1);
}

const admin = createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const ANY = "00000000-0000-0000-0000-000000000000";

async function wipe(table, label = table) {
  const { error, count } = await admin.from(table).delete({ count: "exact" }).neq("id", ANY);
  if (error) throw new Error(`${label}: ${error.message}`);
  console.log(`  ✓ ${label}: ${count ?? 0} baris`);
  return count ?? 0;
}

async function clearMinioSurat() {
  const endpoint = process.env.MINIO_ENDPOINT;
  const accessKey = process.env.MINIO_ACCESS_KEY;
  const secretKey = process.env.MINIO_SECRET_KEY;
  const bucket = process.env.MINIO_BUCKET ?? "manajeman-ft";
  if (!endpoint || !accessKey || !secretKey) {
    console.log("  · MinIO tidak dikonfigurasi — lewati hapus berkas");
    return;
  }

  const s3 = new S3Client({
    region: process.env.MINIO_REGION ?? "us-east-1",
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
  });

  let deleted = 0;
  let token;
  do {
    const listed = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: "surat/",
        ContinuationToken: token,
      }),
    );
    const keys = (listed.Contents ?? []).map((o) => ({ Key: o.Key })).filter((o) => o.Key);
    if (keys.length) {
      await s3.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: keys, Quiet: true },
        }),
      );
      deleted += keys.length;
    }
    token = listed.IsTruncated ? listed.NextContinuationToken : undefined;
  } while (token);

  console.log(`  ✓ berkas MinIO surat/: ${deleted} objek`);
}

async function main() {
  console.log("Reset data persuratan…\n");

  const { error: unlinkErr } = await admin
    .from("surat")
    .update({ balasan_dari_id: null })
    .not("balasan_dari_id", "is", null);
  if (unlinkErr) throw new Error(`unlink balasan: ${unlinkErr.message}`);
  console.log("  ✓ putus tautan balasan");

  await wipe("disposisi");
  await wipe("surat_tracking");
  await wipe("surat_signature");
  await wipe("surat");

  // Notifikasi & audit terkait surat (hapus luas agar meja bersih)
  const { count: notifCount, error: notifErr } = await admin
    .from("notifications")
    .delete({ count: "exact" })
    .neq("id", ANY);
  if (notifErr) throw new Error(`notifications: ${notifErr.message}`);
  console.log(`  ✓ notifications: ${notifCount ?? 0} baris`);

  const { count: auditCount, error: auditErr } = await admin
    .from("audit_logs")
    .delete({ count: "exact" })
    .neq("id", ANY);
  if (auditErr) throw new Error(`audit_logs: ${auditErr.message}`);
  console.log(`  ✓ audit_logs: ${auditCount ?? 0} baris`);

  console.log("");
  await clearMinioSurat();
  await clearSupabaseSurat();

  const localRoot = process.env.LOCAL_UPLOAD_DIR ?? path.join(process.cwd(), "uploads");
  const localSurat = path.join(localRoot, "surat");
  try {
    await rm(localSurat, { recursive: true, force: true });
    console.log("  ✓ uploads/surat lokal dibersihkan");
  } catch {
    console.log("  · tidak ada uploads/surat lokal");
  }

  console.log("\nSelesai. Akun, templat, kategori, dan passkey tetap ada. Siap uji ulang.");
}

async function listSupabaseKeys(admin, prefix = "") {
  const { data, error } = await admin.storage.from("surat").list(prefix, { limit: 1000 });
  if (error) throw error;
  const keys = [];
  for (const item of data ?? []) {
    const pathKey = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id === null) keys.push(...(await listSupabaseKeys(admin, pathKey)));
    else keys.push(pathKey);
  }
  return keys;
}

async function clearSupabaseSurat() {
  try {
    const keys = await listSupabaseKeys(admin);
    if (!keys.length) {
      console.log("  · Supabase storage surat/: kosong");
      return;
    }
    const { error } = await admin.storage.from("surat").remove(keys);
    if (error) throw error;
    console.log(`  ✓ Supabase storage surat/: ${keys.length} objek`);
  } catch (err) {
    console.log(`  · Supabase storage: ${err instanceof Error ? err.message : "lewati"}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
