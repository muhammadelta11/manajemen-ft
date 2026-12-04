import { definePDFJSModule, extractImages, getDocumentProxy } from "unpdf";
import jsQR from "jsqr";
import sharp from "sharp";

definePDFJSModule(() => import("unpdf/pdfjs"));

function tokenFromQrPayload(raw: string): string | null {
  const text = raw.trim();
  try {
    const u = new URL(text);
    const m = u.pathname.match(/\/verifikasi\/([a-f0-9]{16,64})/i);
    if (m?.[1]) return m[1];
  } catch {
    /* bukan URL */
  }
  const m2 = text.match(/\/verifikasi\/([a-f0-9]{16,64})/i);
  if (m2?.[1]) return m2[1];
  if (/^[a-f0-9]{32,64}$/i.test(text)) return text;
  return null;
}

async function decodeQrFromPng(png: Buffer): Promise<string | null> {
  const variants: Buffer[] = [png];
  try {
    const meta = await sharp(png).metadata();
    const w = meta.width ?? 0;
    if (w > 0 && w < 220) {
      variants.push(
        await sharp(png)
          .resize({ width: 320, height: 320, fit: "fill" })
          .png()
          .toBuffer(),
      );
    }
  } catch {
    /* pakai asli saja */
  }

  for (const variant of variants) {
    try {
      const { data, info } = await sharp(variant)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const code = jsQR(new Uint8ClampedArray(data), info.width, info.height, {
        inversionAttempts: "attemptBoth",
      });
      if (!code?.data) continue;
      const token = tokenFromQrPayload(code.data);
      if (token) return token;
    } catch {
      /* coba varian berikutnya */
    }
  }
  return null;
}

/**
 * Baca token verifikasi dari gambar QR yang tertanam di PDF bertanda.
 * Dipakai /cek upload agar sama andalnya dengan pindai barcode kamera.
 */
export async function extractVerifyTokenFromPdf(buffer: Buffer): Promise<string | null> {
  const bytes = new Uint8Array(buffer);
  let pageCount = 1;
  try {
    const proxy = await getDocumentProxy(new Uint8Array(bytes));
    pageCount = proxy.numPages || 1;
  } catch {
    return null;
  }

  // QR biasanya di halaman terakhir; coba beberapa halaman
  const order = [...new Set([pageCount, Math.max(1, pageCount - 1), 1])];

  for (const pageNumber of order) {
    let embedded: Awaited<ReturnType<typeof extractImages>> = [];
    try {
      embedded = await extractImages(new Uint8Array(bytes), pageNumber, { format: "png" });
    } catch {
      continue;
    }

    // QR stamp relatif kecil — prioritaskan gambar sedang (bukan full-page scan)
    const ranked = [...embedded].sort((a, b) => {
      const areaA = a.width * a.height;
      const areaB = b.width * b.height;
      const score = (w: number, h: number, area: number) => {
        const ratio = w / Math.max(1, h);
        const square = Math.abs(1 - ratio);
        // favor near-square mid-size images (QR)
        return square * 1e9 + Math.abs(area - 80_000);
      };
      return score(a.width, a.height, areaA) - score(b.width, b.height, areaB);
    });

    for (const img of ranked) {
      if (img.width < 40 || img.height < 40) continue;
      const token = await decodeQrFromPng(Buffer.from(img.data));
      if (token) return token;
    }
  }

  return null;
}
