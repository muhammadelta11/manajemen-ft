import sharp from "sharp";

/**
 * Buang latar putih/abu terang dari PNG paraf → alpha 0.
 * Aman untuk paraf lama yang masih punya kotak putih.
 */
export async function makeParafTransparent(pngBase64: string): Promise<string> {
  const raw = pngBase64.replace(/^data:image\/png;base64,/, "").trim();
  const input = Buffer.from(raw, "base64");
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    if (r >= 240 && g >= 240 && b >= 240) {
      data[i + 3] = 0;
    }
  }

  const out = await sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toBuffer();

  return out.toString("base64");
}
