import { createHmac, timingSafeEqual } from "crypto";

function captchaSecret() {
  return (
    process.env.CAPTCHA_SECRET?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.TURNSTILE_SECRET?.trim() ||
    "mft-dev-captcha"
  );
}

export type MathCaptchaChallenge = {
  /** Token bertanda tangan (kirim balik ke server) */
  token: string;
  /** Soal yang ditampilkan, mis. "4 + 7" */
  question: string;
};

/** Soal penjumlahan kecil, berlaku ~10 menit. */
export function createMathCaptcha(action: string): MathCaptchaChallenge {
  const a = 2 + Math.floor(Math.random() * 9);
  const b = 1 + Math.floor(Math.random() * 9);
  const exp = Date.now() + 10 * 60 * 1000;
  const safeAction = action.replace(/[^a-z0-9_-]/gi, "").slice(0, 32) || "form";
  const payload = `${safeAction}.${a}.${b}.${exp}`;
  const sig = createHmac("sha256", captchaSecret()).update(payload).digest("base64url");
  return {
    token: `${payload}.${sig}`,
    question: `${a} + ${b}`,
  };
}

export function assertMathCaptcha(input: {
  token: FormDataEntryValue | string | null | undefined;
  answer: FormDataEntryValue | string | null | undefined;
  action: string;
}): void {
  const token = typeof input.token === "string" ? input.token.trim() : "";
  const answerRaw = typeof input.answer === "string" ? input.answer.trim() : "";
  if (!token || !answerRaw) {
    throw new Error("Isi jawaban verifikasi (CAPTCHA).");
  }

  const parts = token.split(".");
  if (parts.length !== 5) {
    throw new Error("Verifikasi kedaluwarsa. Muat ulang soal.");
  }
  const [actionPart, aStr, bStr, expStr, sig] = parts as [string, string, string, string, string];
  const safeAction = input.action.replace(/[^a-z0-9_-]/gi, "").slice(0, 32) || "form";
  if (actionPart !== safeAction) {
    throw new Error("Verifikasi tidak valid untuk formulir ini.");
  }

  const a = Number(aStr);
  const b = Number(bStr);
  const exp = Number(expStr);
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(exp)) {
    throw new Error("Verifikasi tidak valid.");
  }
  if (Date.now() > exp) {
    throw new Error("Verifikasi kedaluwarsa. Muat ulang soal.");
  }

  const payload = `${actionPart}.${a}.${b}.${exp}`;
  const expected = createHmac("sha256", captchaSecret()).update(payload).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    throw new Error("Verifikasi tidak valid. Muat ulang soal.");
  }

  const answer = Number(answerRaw.replace(/\s+/g, ""));
  if (!Number.isFinite(answer) || answer !== a + b) {
    throw new Error("Jawaban verifikasi salah.");
  }
}
