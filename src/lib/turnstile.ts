import "server-only";

import { clientIp } from "@/lib/rate-limit";

type SiteverifyResult = {
  success?: boolean;
  action?: string;
  hostname?: string;
  "error-codes"?: string[];
};

function expectedHostnames(): Set<string> {
  return new Set(
    (process.env.TURNSTILE_HOSTNAMES ?? "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function turnstileEnabled(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET?.trim() && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
}

/**
 * Verifikasi token Turnstile.
 * - Belum dikonfigurasi + bukan production → dilewati (dev lokal).
 * - Production tanpa konfigurasi → ditolak (wajib set env sebelum publish).
 */
export async function assertTurnstile(input: {
  token: FormDataEntryValue | string | null | undefined;
  action: string;
}): Promise<void> {
  const secret = process.env.TURNSTILE_SECRET?.trim() ?? "";
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";
  // Wajib hanya di production Vercel; preview/local boleh tanpa key agar uji tetap jalan.
  const requireBot =
    process.env.VERCEL_ENV === "production" || process.env.TURNSTILE_REQUIRED === "1";

  if (!secret || !siteKey) {
    if (requireBot) {
      throw new Error(
        "Proteksi bot belum dikonfigurasi (TURNSTILE_SECRET / NEXT_PUBLIC_TURNSTILE_SITE_KEY).",
      );
    }
    return;
  }

  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (!token || token.length > 2048) {
    throw new Error("Verifikasi keamanan gagal. Muat ulang halaman lalu coba lagi.");
  }

  const hosts = expectedHostnames();
  if (hosts.size === 0) {
    throw new Error("TURNSTILE_HOSTNAMES belum diisi (contoh: app.fakultas.ac.id,localhost).");
  }

  const ip = await clientIp();
  let result: SiteverifyResult;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        secret,
        response: token,
        remoteip: ip === "unknown" ? "" : ip,
      }),
    });
    if (!res.ok) throw new Error(`siteverify ${res.status}`);
    result = (await res.json()) as SiteverifyResult;
  } catch {
    throw new Error("Tidak bisa memverifikasi proteksi bot. Coba lagi.");
  }

  const hostname = (result.hostname ?? "").toLowerCase();
  if (!result.success || result.action !== input.action || !hosts.has(hostname)) {
    throw new Error("Verifikasi keamanan ditolak. Muat ulang halaman lalu coba lagi.");
  }
}
