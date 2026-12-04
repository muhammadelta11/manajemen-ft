"use server";

import { assertTurnstile } from "@/lib/turnstile";

/** Verifikasi Turnstile dari klien (login) sebelum auth. */
export async function verifyTurnstileAction(
  token: string,
  action: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await assertTurnstile({ token, action });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Verifikasi gagal." };
  }
}
