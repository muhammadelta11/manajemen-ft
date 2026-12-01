import { createHash, randomBytes } from "crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";

export type SignPayload = {
  surat: {
    jenis_surat: string;
    nomor_surat: string;
    tahun_nomor: number;
    tanggal_surat: string;
    perihal: string;
    asal_tujuan: string;
    kode_tracking: string | null;
    file_arsip_checksum: string | null;
  };
  penanda: {
    id: string;
    nama: string;
    nidn_nip: string;
    jabatan: string;
    tipe: "paraf" | "tanda_tangan";
  };
  signed_at: string;
};

/** Token acak untuk URL verifikasi publik (/verifikasi/{token}). */
export function newSignatureToken(): string {
  return randomBytes(16).toString("hex");
}

/**
 * Hash SHA-256 dari (isi dokumen + identitas penanda tangan).
 * Payload diserialisasi secara deterministik (urutan kunci stabil).
 */
export function computeSignatureHash(payload: SignPayload): string {
  // Serialisasi deterministik (urutan kunci stabil di semua level).
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}

export type SignatureLine = {
  nama: string;
  jabatan: string;
  tipe: "paraf" | "tanda_tangan";
  hash: string;
  token: string;
  signed_at: string;
};

/**
 * Hasilkan PDF "Lembar Pengesahan Digital" berisi metadata surat,
 * daftar penanda tangan/paraf, hash, dan QR Code menuju halaman verifikasi.
 * Dibangun dari metadata (bukan menimpa file asli) agar andal untuk semua tipe berkas.
 */
export async function renderPengesahanPdf(input: {
  surat: SignPayload["surat"];
  signatures: SignatureLine[];
  verifyUrl: string;
}): Promise<Buffer> {
  const { surat, signatures, verifyUrl } = input;

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const deep = rgb(0.04, 0.24, 0.29);
  const ink = rgb(0.1, 0.1, 0.1);
  const muted = rgb(0.4, 0.4, 0.4);
  const margin = 50;
  let y = height - margin;

  const text = (
    s: string,
    x: number,
    yy: number,
    size: number,
    f = font,
    color = ink,
  ) => page.drawText(s, { x, y: yy, size, font: f, color });

  // Header
  page.drawRectangle({ x: 0, y: height - 90, width, height: 90, color: deep });
  text("FAKULTAS TEKNIK", margin, height - 42, 16, bold, rgb(1, 1, 1));
  text("Universitas Wahid Hasyim", margin, height - 62, 11, font, rgb(0.85, 0.92, 0.93));
  text("LEMBAR PENGESAHAN DIGITAL", margin, height - 80, 9, bold, rgb(0.8, 0.9, 0.92));

  y = height - 120;
  text("Dokumen ini disahkan secara elektronik dan dapat diverifikasi keabsahannya.", margin, y, 10, font, muted);
  y -= 30;

  // Metadata surat
  const rows: [string, string][] = [
    ["Jenis Surat", surat.jenis_surat === "masuk" ? "Surat Masuk" : "Surat Keluar"],
    ["Nomor Surat", surat.nomor_surat],
    ["Tanggal", String(surat.tanggal_surat).slice(0, 10)],
    ["Perihal", surat.perihal],
    ["Asal / Tujuan", surat.asal_tujuan],
    ["Kode Pelacakan", surat.kode_tracking ?? "-"],
  ];
  for (const [k, v] of rows) {
    text(k, margin, y, 10, bold, ink);
    text(":", margin + 110, y, 10, bold, ink);
    wrapText(page, v, margin + 120, y, width - margin - (margin + 120), 10, font, ink);
    y -= 22;
  }

  y -= 10;
  text("PENANDA TANGAN & PARAF", margin, y, 11, bold, deep);
  y -= 8;
  page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 1, color: deep });
  y -= 20;

  for (const s of signatures) {
    text(`${s.tipe === "tanda_tangan" ? "Ditandatangani" : "Diparaf"} oleh:`, margin, y, 9, font, muted);
    y -= 15;
    text(s.nama, margin, y, 11, bold, ink);
    text(`(${s.jabatan})`, margin + bold.widthOfTextAtSize(s.nama, 11) + 8, y, 10, font, muted);
    y -= 14;
    text(`Waktu: ${new Date(s.signed_at).toLocaleString("id-ID")}`, margin, y, 9, font, muted);
    y -= 12;
    text(`SHA-256: ${s.hash}`, margin, y, 7, font, muted);
    y -= 24;
  }

  // QR Code → halaman verifikasi
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 300 });
  const qrPng = await pdf.embedPng(qrDataUrl);
  const qrSize = 120;
  const qrX = width - margin - qrSize;
  const qrY = margin + 40;
  page.drawImage(qrPng, { x: qrX, y: qrY, width: qrSize, height: qrSize });
  text("Pindai untuk verifikasi:", qrX, qrY + qrSize + 14, 9, bold, deep);
  wrapText(page, verifyUrl, qrX - 10, qrY - 6, qrSize + 30, 7, font, muted);

  // Footer
  page.drawLine({ start: { x: margin, y: margin + 20 }, end: { x: width - margin, y: margin + 20 }, thickness: 0.5, color: muted });
  text(
    "Keabsahan dokumen dijamin melalui hash kriptografis SHA-256. Dokumen tercetak tanpa QR yang valid dianggap tidak sah.",
    margin,
    margin + 6,
    7,
    font,
    muted,
  );

  const bytes = await pdf.save();
  return Buffer.from(bytes);
}

function wrapText(
  page: ReturnType<PDFDocument["addPage"]>,
  value: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  color: ReturnType<typeof rgb>,
) {
  const words = String(value).split(/\s+/);
  let line = "";
  let yy = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(test, size) > maxWidth && line) {
      page.drawText(line, { x, y: yy, size, font, color });
      line = w;
      yy -= size + 3;
    } else {
      line = test;
    }
  }
  if (line) page.drawText(line, { x, y: yy, size, font, color });
}
