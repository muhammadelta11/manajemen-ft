import { cookies } from "next/headers";
import type { SessionUser } from "@/lib/rbac";
import { SIGNING_SESSION_MS } from "@/lib/session-policy";

export const SIGN_COOKIE = "mft_sign_session";

function signingSecret(): string {
  return (
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    "mft-dev-profile"
  );
}

function toBase64Url(text: string) {
  return Buffer.from(text, "utf8").toString("base64url");
}

function fromBase64Url(raw: string) {
  return Buffer.from(raw, "base64url").toString("utf8");
}

async function hmacSign(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(signingSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return Buffer.from(sig).toString("base64url");
}

async function hmacVerify(payload: string, signature: string) {
  const expected = await hmacSign(payload);
  if (expected.length !== signature.length) return false;
  let ok = 0;
  for (let i = 0; i < expected.length; i++) ok |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return ok === 0;
}

export type SigningSession = { uid: string; exp: number };

export async function openSigningSession(userId: string) {
  const exp = Date.now() + SIGNING_SESSION_MS;
  const body = toBase64Url(JSON.stringify({ uid: userId, exp }));
  const token = `${body}.${await hmacSign(body)}`;
  const jar = await cookies();
  jar.set(SIGN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SIGNING_SESSION_MS / 1000),
  });
  return exp;
}

export async function readSigningSession(): Promise<SigningSession | null> {
  const jar = await cookies();
  const raw = jar.get(SIGN_COOKIE)?.value;
  if (!raw) return null;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!(await hmacVerify(body, sig))) return null;
  try {
    const parsed = JSON.parse(fromBase64Url(body)) as SigningSession;
    if (!parsed?.uid || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signingReadyFor(user: Pick<SessionUser, "id">, session: SigningSession | null) {
  return !!session && session.uid === user.id;
}
