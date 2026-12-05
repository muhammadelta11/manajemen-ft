import { headers, cookies } from "next/headers";

const CHALLENGE_COOKIE = "mft_wa_challenge";

function hostnameFromUrl(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  try {
    const u = new URL(raw.includes("://") ? raw : `https://${raw}`);
    return u.hostname || null;
  } catch {
    return null;
  }
}

/**
 * RP ID = hostname tempat passkey didaftarkan.
 * localhost dan domain Vercel berbeda — passkey tidak bisa saling dipakai.
 * Opsional: set WEBAUTHN_RP_ID (mis. domain kustom) jika perlu override.
 */
export async function webAuthnContext() {
  const h = await headers();
  const hostHeader = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const requestHost = hostHeader.split(":")[0]!;

  const configured =
    process.env.WEBAUTHN_RP_ID?.trim() ||
    // Hanya pakai APP URL jika host-nya cocok dengan request (hindari bentrok lokal↔Vercel).
    (() => {
      const fromEnv =
        hostnameFromUrl(process.env.AUTH_URL) || hostnameFromUrl(process.env.NEXT_PUBLIC_APP_URL);
      if (!fromEnv) return null;
      return requestHost === fromEnv || requestHost.endsWith(`.${fromEnv}`) ? fromEnv : null;
    })();

  const rpID = configured || requestHost;
  const proto =
    h.get("x-forwarded-proto") ??
    (requestHost === "localhost" || requestHost === "127.0.0.1" ? "http" : "https");

  return {
    rpID,
    rpName: "Manajemen FT",
    origin: `${proto}://${hostHeader}`,
    requestHost,
  };
}

export async function saveChallenge(kind: "reg" | "auth", challenge: string) {
  const jar = await cookies();
  jar.set(CHALLENGE_COOKIE, `${kind}.${challenge}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 300,
  });
}

export async function takeChallenge(kind: "reg" | "auth") {
  const jar = await cookies();
  const raw = jar.get(CHALLENGE_COOKIE)?.value ?? "";
  jar.delete(CHALLENGE_COOKIE);
  const dot = raw.indexOf(".");
  if (dot <= 0) return null;
  if (raw.slice(0, dot) !== kind) return null;
  return raw.slice(dot + 1);
}

/** Tanda bahwa kata sandi baru diverifikasi untuk pendaftaran/hapus passkey (5 menit). */
const REAUTH_COOKIE = "mft_wa_reauth";

export async function markPasskeyReauth(userId: string) {
  const jar = await cookies();
  const exp = Date.now() + 5 * 60 * 1000;
  jar.set(REAUTH_COOKIE, `${userId}.${exp}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 300,
  });
}

export async function consumePasskeyReauth(userId: string): Promise<boolean> {
  const jar = await cookies();
  const raw = jar.get(REAUTH_COOKIE)?.value ?? "";
  jar.delete(REAUTH_COOKIE);
  const dot = raw.indexOf(".");
  if (dot <= 0) return false;
  if (raw.slice(0, dot) !== userId) return false;
  const exp = Number(raw.slice(dot + 1));
  return Number.isFinite(exp) && Date.now() <= exp;
}

export async function hasPasskeyReauth(userId: string): Promise<boolean> {
  const jar = await cookies();
  const raw = jar.get(REAUTH_COOKIE)?.value ?? "";
  const dot = raw.indexOf(".");
  if (dot <= 0) return false;
  if (raw.slice(0, dot) !== userId) return false;
  const exp = Number(raw.slice(dot + 1));
  return Number.isFinite(exp) && Date.now() <= exp;
}

export async function clearPasskeyReauth() {
  const jar = await cookies();
  jar.delete(REAUTH_COOKIE);
}
