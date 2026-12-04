/**
 * Unggah ulang berkas lokal ./uploads ke Supabase Storage (bucket surat).
 * Usage: npm run db:migrate-uploads
 */
import { createClient } from "@supabase/supabase-js";
import { readdir, readFile, stat } from "fs/promises";
import path from "path";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = "surat";
const root = path.join(process.cwd(), "uploads");

if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SECRET_KEY di .env.local");
  process.exit(1);
}

const admin = createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function walk(dir, base = dir) {
  const out = [];
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full, base)));
    else out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out;
}

async function main() {
  const { data: buckets } = await admin.storage.listBuckets();
  if (!(buckets ?? []).some((b) => b.name === bucket)) {
    const { error } = await admin.storage.createBucket(bucket, {
      public: false,
      fileSizeLimit: 10 * 1024 * 1024,
      allowedMimeTypes: ["application/pdf", "image/jpeg", "image/png"],
    });
    if (error) throw error;
    console.log("Bucket 'surat' dibuat.");
  }

  const files = await walk(root);
  if (files.length === 0) {
    console.log("Tidak ada berkas di ./uploads");
    return;
  }

  let ok = 0;
  for (const key of files) {
    const buf = await readFile(path.join(root, key));
    const mime = key.endsWith(".png")
      ? "image/png"
      : key.endsWith(".jpg") || key.endsWith(".jpeg")
        ? "image/jpeg"
        : "application/pdf";
    const { error } = await admin.storage.from(bucket).upload(key, buf, {
      contentType: mime,
      upsert: true,
    });
    if (error) {
      console.error("  ✗", key, error.message);
    } else {
      ok += 1;
      console.log("  ✓", key, (await stat(path.join(root, key))).size);
    }
  }
  console.log(`\nSelesai: ${ok}/${files.length} berkas di bucket '${bucket}'.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
