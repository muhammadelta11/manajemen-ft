import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { clearProfileCookie } from "@/lib/profile-cookie";

export const instant = false;

/** Bersihkan cookie sesi di Route Handler (boleh mutate cookies), lalu ke login. */
export async function GET(req: Request) {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch {
    /* ignore */
  }
  try {
    await clearProfileCookie();
  } catch {
    /* ignore */
  }

  const url = new URL("/login", req.url);
  url.searchParams.set("sesi", "habis");
  return NextResponse.redirect(url);
}
