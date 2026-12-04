import { headers } from "next/headers";

const buckets = new Map<string, number[]>();

export type RateLimitOptions = {
  /** Maksimum hit dalam jendela waktu */
  limit: number;
  /** Panjang jendela (ms) */
  windowMs: number;
  message?: string;
};

/** Rate limit in-memory per key (IP/kontak). Cukup untuk satu instance; di multi-instance tetap mengurangi abuse. */
export function assertRateLimit(key: string, opts: RateLimitOptions) {
  const now = Date.now();
  const stamps = (buckets.get(key) ?? []).filter((t) => now - t < opts.windowMs);
  if (stamps.length >= opts.limit) {
    throw new Error(
      opts.message ?? "Terlalu banyak permintaan. Coba lagi beberapa menit lagi.",
    );
  }
  stamps.push(now);
  buckets.set(key, stamps);

  // Cegah Map membengkak
  if (buckets.size > 5_000) {
    for (const [k, v] of buckets) {
      const kept = v.filter((t) => now - t < opts.windowMs);
      if (!kept.length) buckets.delete(k);
      else buckets.set(k, kept);
    }
  }
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

/** true jika diizinkan; false jika ditolak (untuk jalur yang tidak melempar). */
export function tryRateLimit(key: string, opts: RateLimitOptions): boolean {
  try {
    assertRateLimit(key, opts);
    return true;
  } catch {
    return false;
  }
}
