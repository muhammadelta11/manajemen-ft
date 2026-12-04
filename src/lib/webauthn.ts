import { headers, cookies } from "next/headers";

const CHALLENGE_COOKIE = "mft_wa_challenge";

export async function webAuthnContext() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const hostname = host.split(":")[0];
  const proto =
    h.get("x-forwarded-proto") ?? (hostname === "localhost" || hostname === "127.0.0.1" ? "http" : "https");
  return {
    rpID: hostname,
    rpName: "Manajemen FT",
    origin: `${proto}://${host}`,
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
