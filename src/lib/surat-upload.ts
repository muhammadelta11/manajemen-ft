const MAX_BYTES = 8 * 1024 * 1024;

const ALLOWED_EXT = new Set(["pdf", "jpg", "jpeg", "png"]);

/** Ekstensi yang tidak pernah diterima, termasuk bila diselipkan di depan .pdf. */
const BLOCKED_EXT = new Set([
  "php",
  "phtml",
  "phar",
  "exe",
  "dll",
  "js",
  "mjs",
  "cjs",
  "html",
  "htm",
  "svg",
  "hta",
  "bat",
  "cmd",
  "ps1",
  "sh",
  "asp",
  "aspx",
  "jsp",
  "cgi",
  "zip",
  "rar",
  "7z",
  "doc",
  "docx",
  "docm",
  "xls",
  "xlsm",
  "iso",
  "scr",
  "com",
  "msi",
  "apk",
  "jar",
]);

export type CheckedSuratFile = {
  buffer: Buffer;
  mime: "application/pdf" | "image/jpeg" | "image/png";
  ext: "pdf" | "jpg" | "png";
};

/**
 * Pemeriksaan unggahan publik /kirim.
 * Jenis ditentukan dari isi berkas, bukan dari label yang dikirim browser.
 */
export async function inspectPublicSuratFile(file: File): Promise<CheckedSuratFile> {
  if (!(file instanceof File) || file.size <= 0) {
    throw new Error("Lampirkan softfile surat (PDF, JPG, atau PNG).");
  }
  if (file.size > MAX_BYTES) {
    throw new Error("Ukuran berkas melebihi 8 MB.");
  }

  assertName(file.name || "");
  if (file.type && !["application/pdf", "image/jpeg", "image/png", "application/octet-stream"].includes(file.type)) {
    throw new Error("Jenis berkas ditolak. Hanya PDF, JPG, atau PNG.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length === 0 || buffer.length > MAX_BYTES) {
    throw new Error("Ukuran berkas tidak valid.");
  }

  const sniffed = sniff(buffer);
  if (!sniffed) {
    throw new Error("Isi berkas tidak dikenali sebagai PDF, JPG, atau PNG.");
  }
  assertExtensionMatches(file.name || "", sniffed.ext);
  if (sniffed.ext === "pdf") assertPlainPdf(buffer);
  else assertNoActivePayload(buffer);

  return { buffer, mime: sniffed.mime, ext: sniffed.ext };
}

function assertName(name: string) {
  if (name.length > 180 || /[\0\r\n]/.test(name) || name.includes("..") || /[\\/]/.test(name)) {
    throw new Error("Nama berkas tidak valid.");
  }
  const parts = name.toLowerCase().split(".").slice(1);
  if (parts.length === 0 || parts.length > 1) {
    throw new Error("Nama berkas harus berakhiran .pdf, .jpg, atau .png saja.");
  }
  if (BLOCKED_EXT.has(parts[0]) || !ALLOWED_EXT.has(parts[0])) {
    throw new Error("Jenis berkas ditolak. Hanya PDF, JPG, atau PNG.");
  }
}

function assertExtensionMatches(name: string, ext: CheckedSuratFile["ext"]) {
  const suffix = name.toLowerCase().split(".").pop();
  const ok =
    (ext === "pdf" && suffix === "pdf") ||
    (ext === "jpg" && (suffix === "jpg" || suffix === "jpeg")) ||
    (ext === "png" && suffix === "png");
  if (!ok) {
    throw new Error("Isi berkas tidak sesuai dengan ekstensi namanya.");
  }
}

function sniff(buffer: Buffer): Pick<CheckedSuratFile, "mime" | "ext"> | null {
  if (buffer.subarray(0, 2).toString("latin1") === "MZ" || buffer.subarray(0, 4).toString("latin1") === "\u007fELF") {
    return null;
  }
  if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") {
    return { mime: "application/pdf", ext: "pdf" };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    buffer.length > 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  return null;
}

function assertPlainPdf(buffer: Buffer) {
  const head = buffer.subarray(0, 1024).toString("latin1");
  if (!head.includes("%PDF-")) throw new Error("PDF tidak valid.");
  const tail = buffer.subarray(Math.max(0, buffer.length - 2048)).toString("latin1");
  if (!tail.includes("%%EOF")) throw new Error("PDF tidak utuh.");

  const text = buffer.toString("latin1");
  const lowered = text.toLowerCase();
  const active =
    /\/javascript\b/.test(lowered) ||
    /\/js[\s/<(]/.test(lowered) ||
    /\/launch\b/.test(lowered) ||
    /\/openaction\b/.test(lowered) ||
    /\/aa[\s<]/.test(lowered) ||
    /\/embeddedfile\b/.test(lowered) ||
    /\/richmedia\b/.test(lowered) ||
    /\/xfa\b/.test(lowered) ||
    /\/submitform\b/.test(lowered) ||
    lowered.includes("<?php") ||
    lowered.includes("<script");
  if (active) {
    throw new Error("PDF berisi unsur aktif dan ditolak. Kirim PDF surat biasa.");
  }
}

function assertNoActivePayload(buffer: Buffer) {
  const text = buffer.toString("latin1").toLowerCase();
  if (text.includes("<?php") || text.includes("<script") || text.includes("<html") || text.includes("javascript:")) {
    throw new Error("Berkas berisi isi yang tidak diizinkan.");
  }
  if (buffer[0] === 0xff && (buffer[buffer.length - 2] !== 0xff || buffer[buffer.length - 1] !== 0xd9)) {
    throw new Error("Foto JPG tidak utuh.");
  }
  if (buffer[0] === 0x89 && !buffer.subarray(Math.max(0, buffer.length - 32)).includes(Buffer.from("IEND"))) {
    throw new Error("Foto PNG tidak utuh.");
  }
}
