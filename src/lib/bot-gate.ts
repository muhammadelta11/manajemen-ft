import "server-only";

import { assertMathCaptcha } from "@/lib/simple-captcha";
import { assertTurnstile, turnstileEnabled } from "@/lib/turnstile";

/**
 * Proteksi bot untuk formulir publik.
 * - Jika Turnstile dikonfigurasi → pakai Turnstile
 * - Jika tidak → CAPTCHA matematika sederhana (selalu aktif)
 */
export async function assertBotGate(
  formData: FormData,
  action: string,
): Promise<void> {
  if (turnstileEnabled()) {
    await assertTurnstile({
      token: formData.get("cf-turnstile-response"),
      action,
    });
    return;
  }

  assertMathCaptcha({
    token: formData.get("captcha_token"),
    answer: formData.get("captcha_answer"),
    action,
  });
}

export async function assertBotGateFields(input: {
  action: string;
  turnstileToken?: string;
  captchaToken?: string;
  captchaAnswer?: string;
}): Promise<void> {
  if (turnstileEnabled()) {
    await assertTurnstile({
      token: input.turnstileToken ?? "",
      action: input.action,
    });
    return;
  }

  assertMathCaptcha({
    token: input.captchaToken,
    answer: input.captchaAnswer,
    action: input.action,
  });
}
