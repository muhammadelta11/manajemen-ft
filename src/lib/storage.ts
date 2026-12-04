import { createHash, randomUUID } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { createAdminClient } from "@/lib/supabase/admin";
import { compressBerkas } from "@/lib/compress-berkas";

const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png"]);
const MAX_BYTES = 10 * 1024 * 1024;
const SUPABASE_BUCKET = "surat";

export type StoredFile = {
  key: string;
  mime: string;
  size: number;
  checksum: string;
};

function getS3() {
  const endpoint = process.env.MINIO_ENDPOINT?.trim();
  const accessKey = process.env.MINIO_ACCESS_KEY?.trim();
  const secretKey = process.env.MINIO_SECRET_KEY?.trim();
  if (!endpoint || !accessKey || !secretKey) return null;

  return new S3Client({
    region: process.env.MINIO_REGION ?? "us-east-1",
    endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: accessKey,
      secretAccessKey: secretKey,
    },
  });
}

function useLocalDisk() {
  // Disk lokal hanya untuk development — di Vercel/serverless tidak persisten.
  if (process.env.VERCEL) return false;
  return process.env.STORAGE_DRIVER === "local" || process.env.NODE_ENV === "development";
}

export function assertAllowedFile(mime: string, size: number) {
  if (!ALLOWED_MIME.has(mime)) {
    throw new Error("Tipe berkas tidak diizinkan. Gunakan PDF, JPG, atau PNG.");
  }
  if (size > MAX_BYTES) {
    throw new Error("Ukuran berkas melebihi 10 MB.");
  }
}

function buildKey(folder: string, filename: string) {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  return `${folder}/${yyyy}/${mm}/${randomUUID()}-${safe}`;
}

function assertSafeKey(key: string) {
  if (!key || key.includes("..") || key.startsWith("/") || key.includes("\\")) {
    throw new Error("Kunci berkas tidak valid.");
  }
}

/** Pastikan bucket private ada (idempotent). */
async function ensureSuratBucket() {
  const admin = createAdminClient();
  const { data: buckets } = await admin.storage.listBuckets();
  if ((buckets ?? []).some((b) => b.name === SUPABASE_BUCKET)) return;
  const { error } = await admin.storage.createBucket(SUPABASE_BUCKET, {
    public: false,
    fileSizeLimit: MAX_BYTES,
    allowedMimeTypes: [...ALLOWED_MIME],
  });
  if (error && !/already exists|duplicate/i.test(error.message)) {
    throw new Error(`Gagal menyiapkan penyimpanan berkas: ${error.message}`);
  }
}

async function putSupabase(key: string, buffer: Buffer, mime: string) {
  await ensureSuratBucket();
  const admin = createAdminClient();
  const { error } = await admin.storage.from(SUPABASE_BUCKET).upload(key, buffer, {
    contentType: mime,
    upsert: true,
  });
  if (error) throw new Error(`Gagal mengunggah berkas: ${error.message}`);
}

async function readSupabase(key: string): Promise<Buffer> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(SUPABASE_BUCKET).download(key);
  if (error || !data) throw new Error(error?.message ?? "Berkas tidak ditemukan di storage.");
  return Buffer.from(await data.arrayBuffer());
}

/** Simpan berkas yang sudah lolos pemeriksaan isi. Nama di server tidak memakai nama pengirim. */
export async function storeCheckedFile(
  folder: "surat",
  file: { buffer: Buffer; mime: string; ext: "pdf" | "jpg" | "png" },
): Promise<StoredFile> {
  assertAllowedFile(file.mime, file.buffer.length);
  const compressed = await compressBerkas(file.mime, file.buffer);
  assertAllowedFile(compressed.mime, compressed.buffer.length);
  const checksum = createHash("sha256").update(compressed.buffer).digest("hex");
  const key = buildKey(folder, `surat.${compressed.ext}`);
  await putObject(key, compressed.buffer, compressed.mime);
  if (compressed.after < compressed.before) {
    console.info(
      `[storage] kompres ${folder}: ${compressed.before} → ${compressed.after} byte (−${Math.round(
        (1 - compressed.after / compressed.before) * 100,
      )}%)`,
    );
  }
  return { key, mime: compressed.mime, size: compressed.buffer.length, checksum };
}

export async function storeFile(
  folder: "surat" | "bukti-aktivitas",
  file: File,
): Promise<StoredFile> {
  const buffer = Buffer.from(await file.arrayBuffer());
  assertAllowedFile(file.type, buffer.length);
  const compressed = await compressBerkas(file.type || "application/octet-stream", buffer);
  assertAllowedFile(compressed.mime, compressed.buffer.length);
  const checksum = createHash("sha256").update(compressed.buffer).digest("hex");
  const baseName = file.name.replace(/\.[^.]+$/, "") || "berkas";
  const key = buildKey(folder, `${baseName}.${compressed.ext}`);
  await putObject(key, compressed.buffer, compressed.mime);
  if (compressed.after < compressed.before) {
    console.info(
      `[storage] kompres ${folder}: ${compressed.before} → ${compressed.after} byte (−${Math.round(
        (1 - compressed.after / compressed.before) * 100,
      )}%)`,
    );
  }

  return {
    key,
    mime: compressed.mime,
    size: compressed.buffer.length,
    checksum,
  };
}

function resolveLocalPath(key: string) {
  // uploads/ hanya dipakai di development lokal — abaikan tracing Turbopack/Vercel.
  const root = process.env.LOCAL_UPLOAD_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "uploads");
  const full = path.join(/*turbopackIgnore: true*/ root, key);
  const resolvedRoot = path.resolve(/*turbopackIgnore: true*/ root);
  const resolvedFull = path.resolve(/*turbopackIgnore: true*/ full);
  if (!resolvedFull.startsWith(resolvedRoot + path.sep)) {
    throw new Error("Lokasi penyimpanan tidak valid.");
  }
  return { root: resolvedRoot, full: resolvedFull };
}

async function putObject(key: string, buffer: Buffer, mime: string) {
  assertSafeKey(key);
  const s3 = getS3();
  const bucket = process.env.MINIO_BUCKET ?? "manajeman-ft";
  if (s3) {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: buffer,
        ContentType: mime,
      }),
    );
    return;
  }

  // Prefer Supabase Storage (tahan lama di production). Mirror ke disk lokal di development.
  await putSupabase(key, buffer, mime);

  if (useLocalDisk()) {
    try {
      const { full } = resolveLocalPath(key);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, buffer);
    } catch {
      /* mirror lokal opsional */
    }
  }
}

/** Hapus objek berkas dari MinIO / Supabase / disk lokal. */
export async function deleteStoredFile(key: string): Promise<void> {
  assertSafeKey(key);
  const s3 = getS3();
  if (s3) {
    await s3.send(
      new DeleteObjectCommand({
        Bucket: process.env.MINIO_BUCKET ?? "manajeman-ft",
        Key: key,
      }),
    );
    return;
  }

  try {
    const admin = createAdminClient();
    await admin.storage.from(SUPABASE_BUCKET).remove([key]);
  } catch {
    /* lanjut coba lokal */
  }

  if (useLocalDisk()) {
    try {
      const { unlink } = await import("fs/promises");
      const { full } = resolveLocalPath(key);
      await unlink(full);
    } catch {
      /* ignore */
    }
  }
}

/** Baca berkas yang disimpan lewat storeFile / storeCheckedFile. */
export async function readStoredFile(key: string): Promise<Buffer> {
  assertSafeKey(key);
  const s3 = getS3();
  const bucket = process.env.MINIO_BUCKET ?? "manajeman-ft";
  const errors: string[] = [];

  if (s3) {
    try {
      const out = await s3.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );
      const bytes = await out.Body?.transformToByteArray();
      if (!bytes) throw new Error("Berkas kosong di MinIO.");
      return Buffer.from(bytes);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "MinIO gagal");
      /* lanjut coba Supabase */
    }
  }

  // Coba Supabase dulu, lalu disk lokal (berkas lama sebelum migrasi storage).
  try {
    return await readSupabase(key);
  } catch (supabaseErr) {
    errors.push(supabaseErr instanceof Error ? supabaseErr.message : "Supabase gagal");
    if (useLocalDisk()) {
      try {
        const { full } = resolveLocalPath(key);
        return await readFile(/*turbopackIgnore: true*/ full);
      } catch (localErr) {
        errors.push(localErr instanceof Error ? localErr.message : "Disk lokal gagal");
      }
    }
    throw new Error(`Berkas surat tidak bisa dibaca. (${errors.join("; ")})`);
  }
}
