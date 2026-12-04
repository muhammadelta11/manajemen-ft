import { createHash, randomUUID } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";

const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png"]);
const MAX_BYTES = 10 * 1024 * 1024;

export type StoredFile = {
  key: string;
  mime: string;
  size: number;
  checksum: string;
};

function getS3() {
  const endpoint = process.env.MINIO_ENDPOINT;
  const accessKey = process.env.MINIO_ACCESS_KEY;
  const secretKey = process.env.MINIO_SECRET_KEY;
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

/** Simpan berkas yang sudah lolos pemeriksaan isi. Nama di server tidak memakai nama pengirim. */
export async function storeCheckedFile(
  folder: "surat",
  file: { buffer: Buffer; mime: string; ext: "pdf" | "jpg" | "png" },
): Promise<StoredFile> {
  assertAllowedFile(file.mime, file.buffer.length);
  const checksum = createHash("sha256").update(file.buffer).digest("hex");
  const key = buildKey(folder, `surat.${file.ext}`);
  await putObject(key, file.buffer, file.mime);
  return { key, mime: file.mime, size: file.buffer.length, checksum };
}

export async function storeFile(
  folder: "surat" | "bukti-aktivitas",
  file: File,
): Promise<StoredFile> {
  const buffer = Buffer.from(await file.arrayBuffer());
  assertAllowedFile(file.type, buffer.length);
  const checksum = createHash("sha256").update(buffer).digest("hex");
  const key = buildKey(folder, file.name);
  await putObject(key, buffer, file.type);

  return {
    key,
    mime: file.type,
    size: buffer.length,
    checksum,
  };
}

function resolveLocalPath(key: string) {
  const root = process.env.LOCAL_UPLOAD_DIR ?? path.join(process.cwd(), "uploads");
  const full = path.join(root, key);
  const resolvedRoot = path.resolve(root);
  const resolvedFull = path.resolve(full);
  if (!resolvedFull.startsWith(resolvedRoot + path.sep)) {
    throw new Error("Lokasi penyimpanan tidak valid.");
  }
  return { root: resolvedRoot, full: resolvedFull };
}

async function putObject(key: string, buffer: Buffer, mime: string) {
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
  const { full } = resolveLocalPath(key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, buffer);
}

/** Baca berkas yang disimpan lewat storeFile / storeCheckedFile. */
export async function readStoredFile(key: string): Promise<Buffer> {
  if (!key || key.includes("..") || key.startsWith("/") || key.includes("\\")) {
    throw new Error("Kunci berkas tidak valid.");
  }
  const s3 = getS3();
  const bucket = process.env.MINIO_BUCKET ?? "manajeman-ft";
  if (s3) {
    const out = await s3.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
    const bytes = await out.Body?.transformToByteArray();
    if (!bytes) throw new Error("Berkas kosong.");
    return Buffer.from(bytes);
  }
  const { full } = resolveLocalPath(key);
  return readFile(full);
}
