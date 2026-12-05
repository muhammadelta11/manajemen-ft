"use server";

import { createMathCaptcha } from "@/lib/simple-captcha";
import { turnstileEnabled } from "@/lib/turnstile";
import { assertBotGateFields } from "@/lib/bot-gate";

/** Ambil soal CAPTCHA baru (null jika Turnstile aktif). */
export async function issueMathCaptchaAction(action: string) {
  if (turnstileEnabled()) return null;
  return createMathCaptcha(action);
}

/** Verifikasi bot gate dari klien (login). */
export async function verifyBotGateAction(input: {
  action: string;
  turnstileToken?: string;
  captchaToken?: string;
  captchaAnswer?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await assertBotGateFields(input);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Verifikasi gagal." };
  }
}
