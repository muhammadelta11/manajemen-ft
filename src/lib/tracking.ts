import { randomBytes } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SuratStatus } from "@/lib/surat-flow";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // tanpa karakter ambigu (0/O/1/I)

function randomCode(len: number) {
  const bytes = randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

/** Kode pelacakan unik seperti resi: FT-M-2026-XXXXXX / FT-K-2026-XXXXXX */
export async function generateKodeTracking(
  jenis: "masuk" | "keluar",
  tahun: number,
): Promise<string> {
  const admin = createAdminClient();
  const prefix = `FT-${jenis === "masuk" ? "M" : "K"}-${tahun}-`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const kode = prefix + randomCode(6);
    const { data } = await admin
      .from("surat")
      .select("id")
      .eq("kode_tracking", kode)
      .maybeSingle();
    if (!data) return kode;
  }
  // fallback sangat jarang
  return prefix + randomCode(10);
}

/** Catat satu kejadian pada jejak pelacakan surat. */
export async function logTracking(input: {
  suratId: string;
  status?: SuratStatus;
  judul: string;
  keterangan?: string;
  actorId?: string | null;
  actorNama?: string | null;
  isPublic?: boolean;
}) {
  const admin = createAdminClient();
  await admin.from("surat_tracking").insert({
    surat_id: input.suratId,
    status: input.status ?? null,
    judul: input.judul,
    keterangan: input.keterangan ?? null,
    actor_id: input.actorId ?? null,
    actor_nama: input.actorNama ?? null,
    is_public: input.isPublic ?? true,
  });
}
