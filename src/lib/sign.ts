import { createHash, randomBytes } from "crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import type { QrLayout } from "@/lib/dokumen-integritas";
import { DEFAULT_QR_LAYOUT } from "@/lib/dokumen-integritas";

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
  /** Tata letak cap pada halaman asli (paraf/QR). */
  stamp_layout?: QrLayout;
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
  // stamp_layout tidak ikut hash agar posisi visual bisa disesuaikan tanpa invalidasi.
  const { stamp_layout: _layout, ...rest } = payload;
  return createHash("sha256").update(stableStringify(rest)).digest("hex");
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
  /** PNG base64 coretan paraf (hanya untuk tipe paraf). */
  imagePng?: string | null;
  layout?: QrLayout | null;
};

/**
 * @deprecated Lembar terpisah tidak lagi dipakai — cap di halaman asli.
 * Tetap diekspor bila ada referensi lama.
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

  page.drawRectangle({ x: 0, y: height - 90, width, height: 90, color: deep });
  text("FAKULTAS TEKNIK", margin, height - 42, 16, bold, rgb(1, 1, 1));
  text("Universitas Wahid Hasyim", margin, height - 62, 11, font, rgb(0.85, 0.92, 0.93));
  text("LEMBAR PENGESAHAN DIGITAL", margin, height - 80, 9, bold, rgb(0.8, 0.9, 0.92));

  y = height - 120;
  text("Dokumen ini disahkan secara elektronik dan dapat diverifikasi keabsahannya.", margin, y, 10, font, muted);
  y -= 30;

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
  text("PENGESAHAN", margin, y, 11, bold, deep);
  y -= 8;
  page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 1, color: deep });
  y -= 16;

  const dean = signatures.find((s) => s.tipe === "tanda_tangan");
  const parafs = signatures.filter((s) => s.tipe === "paraf");

  if (dean) {
    text("Ditandatangani secara digital oleh", margin, y, 9, font, muted);
    y -= 78;
    let parafX = margin;
    for (const p of parafs) {
      if (p.imagePng) {
        try {
          const png = await pdf.embedPng(Buffer.from(p.imagePng, "base64"));
          const boxW = 92;
          const boxH = 48;
          page.drawImage(png, { x: parafX, y: y + 18, width: boxW, height: boxH });
          page.drawText(p.jabatan, { x: parafX, y: y + 8, size: 7, font, color: muted });
          parafX += boxW + 12;
        } catch {
          /* gambar paraf rusak diabaikan */
        }
      }
    }
    y -= 4;
    text(dean.nama, margin, y, 13, bold, ink);
    y -= 14;
    text(dean.jabatan, margin, y, 10, font, muted);
    y -= 14;
    text(`Waktu: ${new Date(dean.signed_at).toLocaleString("id-ID")}`, margin, y, 9, font, muted);
    y -= 12;
    text(`SHA-256: ${dean.hash}`, margin, y, 7, font, muted);
    y -= 22;
  }

  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 300 });
  const qrPng = await pdf.embedPng(qrDataUrl);
  const qrSize = 120;
  const qrX = width - margin - qrSize;
  const qrY = margin + 40;
  page.drawImage(qrPng, { x: qrX, y: qrY, width: qrSize, height: qrSize });
  text("Pindai untuk verifikasi:", qrX, qrY + qrSize + 14, 9, bold, deep);
  wrapText(page, verifyUrl, qrX - 10, qrY - 6, qrSize + 30, 7, font, muted);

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

export type StampMark =
  | { kind: "qr"; verifyUrl: string; layout: QrLayout }
  | { kind: "paraf"; pngBase64: string; layout: QrLayout };

function resolvePageIndex(pageCount: number, page: number) {
  if (page < 0) return pageCount - 1;
  return Math.min(Math.max(0, page), pageCount - 1);
}

/** Ukuran kotak = sizePct% dari lebar halaman (sama dengan pratinjau). */
export function layoutToPdfRect(
  pageWidth: number,
  pageHeight: number,
  layout: QrLayout,
) {
  const size = (layout.sizePct / 100) * pageWidth;
  const x = (layout.xPct / 100) * pageWidth;
  const yFromTop = (layout.yPct / 100) * pageHeight;
  const y = pageHeight - yFromTop - size;
  return { x, y, size };
}

/**
 * Tempel satu atau lebih tanda (QR / paraf) ke PDF surat asli — tanpa halaman tambahan.
 */
export async function stampMarksOnPdf(
  pdfBytes: Buffer,
  marks: StampMark[],
): Promise<Buffer> {
  if (!marks.length) return pdfBytes;
  const pdf = await PDFDocument.load(pdfBytes);
  const pages = pdf.getPages();
  if (!pages.length) throw new Error("PDF kosong.");

  for (const mark of marks) {
    const pageIndex = resolvePageIndex(pages.length, mark.layout.page);
    const page = pages[pageIndex]!;
    const { width, height } = page.getSize();
    const { x, y, size } = layoutToPdfRect(width, height, mark.layout);

    if (mark.kind === "qr") {
      const qrDataUrl = await QRCode.toDataURL(mark.verifyUrl, { margin: 1, width: 400 });
      const qrPng = await pdf.embedPng(qrDataUrl);
      page.drawRectangle({
        x: x - 3,
        y: y - 3,
        width: size + 6,
        height: size + 6,
        color: rgb(1, 1, 1),
        opacity: 0.95,
      });
      page.drawImage(qrPng, { x, y, width: size, height: size });
      // Teks URL di bawah QR agar /cek bisa mengekstrak token dari isi PDF
      try {
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        const label = mark.verifyUrl.slice(0, 96);
        const fontSize = Math.max(4, Math.min(7, size * 0.08));
        page.drawText(label, {
          x,
          y: Math.max(4, y - fontSize - 2),
          size: fontSize,
          font,
          color: rgb(0.25, 0.25, 0.28),
          maxWidth: size + 8,
        });
      } catch {
        /* font gagal — QR tetap ada */
      }
    } else {
      try {
        const { makeParafTransparent } = await import("@/lib/paraf-image");
        const clean = await makeParafTransparent(mark.pngBase64);
        const png = await pdf.embedPng(Buffer.from(clean, "base64"));
        const aspect = png.height / Math.max(1, png.width);
        const drawH = size * aspect;
        const drawY = height - (mark.layout.yPct / 100) * height - drawH;
        page.drawImage(png, { x, y: drawY, width: size, height: drawH });
      } catch {
        /* gambar paraf rusak diabaikan */
      }
    }
  }

  return Buffer.from(await pdf.save());
}

/**
 * Tempel QR verifikasi ke PDF surat asli pada posisi/ukuran yang dipilih Dekan.
 */
export async function stampQrOnPdf(
  pdfBytes: Buffer,
  verifyUrl: string,
  layout: QrLayout = DEFAULT_QR_LAYOUT,
): Promise<Buffer> {
  return stampMarksOnPdf(pdfBytes, [{ kind: "qr", verifyUrl, layout }]);
}

function wrapText(
  page: ReturnType<PDFDocument["addPage"]>,
  value: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  font: Awaited<ReturnType<typeof PDFDocument.prototype.embedFont>>,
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
