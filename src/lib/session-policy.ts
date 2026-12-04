import type { SessionUser } from "@/lib/rbac";

/** Sesi akun pimpinan: 30 menit sejak login, tidak diperpanjang otomatis. */
export const PIMPINAN_SESSION_MS = 30 * 60 * 1000;

/** Sesi tanda tangan setelah passkey: 15 menit, lalu biometrik diminta lagi. */
export const SIGNING_SESSION_MS = 15 * 60 * 1000;

export function pimpinanSessionExpired(user: Pick<SessionUser, "role" | "loginAt">) {
  if (user.role !== "pimpinan") return false;
  if (!user.loginAt) return true;
  return Date.now() - user.loginAt > PIMPINAN_SESSION_MS;
}
