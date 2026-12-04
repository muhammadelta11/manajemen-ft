"use server";

import { revalidatePath } from "next/cache";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { requireUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveChallenge, takeChallenge, webAuthnContext } from "@/lib/webauthn";
import { openSigningSession } from "@/lib/sign-session";
import { writeAudit } from "@/lib/audit";
import { sendEmail } from "@/lib/email";

function canEnroll(role: string) {
  return role === "pimpinan" || role === "super_admin";
}

type CredRow = {
  credential_id: string;
  public_key: string;
  counter: number;
  transports: string[] | null;
};

export async function beginPasskeyRegisterAction() {
  const user = await requireUser();
  if (!canEnroll(user.role)) throw new Error("Hanya pejabat yang dapat mendaftarkan passkey.");

  const admin = createAdminClient();
  const { data } = await admin
    .from("webauthn_credentials")
    .select("credential_id, transports")
    .eq("user_id", user.id);

  const { rpID, rpName } = await webAuthnContext();
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: user.email,
    userDisplayName: user.name,
    userID: new TextEncoder().encode(user.id),
    attestationType: "none",
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "required",
    },
    excludeCredentials: (data ?? []).map((c) => ({
      id: c.credential_id as string,
      transports: (c.transports as string[] | null) ?? undefined,
    })),
  });

  await saveChallenge("reg", options.challenge);
  return options;
}

export async function finishPasskeyRegisterAction(
  deviceName: string,
  response: RegistrationResponseJSON,
) {
  const user = await requireUser();
  if (!canEnroll(user.role)) throw new Error("Tidak diizinkan.");

  const challenge = await takeChallenge("reg");
  if (!challenge) throw new Error("Sesi pendaftaran passkey kedaluwarsa. Ulangi.");

  const { rpID, origin } = await webAuthnContext();
  const verified = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  });
  if (!verified.verified || !verified.registrationInfo) {
    throw new Error("Passkey tidak sah.");
  }

  const cred = verified.registrationInfo.credential;
  const admin = createAdminClient();
  const { error } = await admin.from("webauthn_credentials").insert({
    user_id: user.id,
    credential_id: cred.id,
    public_key: Buffer.from(cred.publicKey).toString("base64url"),
    counter: cred.counter,
    transports: response.response.transports ?? null,
    device_name: deviceName.trim() || "Perangkat pejabat",
  });
  if (error) throw new Error(error.message);

  await writeAudit({
    actorId: user.id,
    aksi: "passkey_daftar",
    entitas: "webauthn",
    entitasId: cred.id,
    detail: { perangkat: deviceName.trim() || "Perangkat pejabat" },
  });

  void sendEmail({
    to: user.email,
    subject: "Passkey baru terdaftar di Manajemen FT",
    text: `Halo ${user.name},\n\nPasskey baru (${deviceName.trim() || "perangkat"}) baru saja didaftarkan pada akun Anda.\nJika ini bukan Anda, segera hubungi Super Admin dan ganti kata sandi.\n`,
  });

  revalidatePath("/profil");
}

export async function beginPasskeyAssertAction() {
  const user = await requireUser();
  const admin = createAdminClient();
  const { data } = await admin
    .from("webauthn_credentials")
    .select("credential_id, transports")
    .eq("user_id", user.id);

  if (!data?.length) {
    throw new Error("Belum ada passkey. Daftarkan dulu di menu Pengaturan pada perangkat pejabat.");
  }

  const { rpID } = await webAuthnContext();
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: data.map((c) => ({
      id: c.credential_id as string,
      transports: (c.transports as string[] | null) ?? undefined,
    })),
  });
  await saveChallenge("auth", options.challenge);
  return options;
}

export async function finishPasskeyAssertAction(response: AuthenticationResponseJSON) {
  const user = await requireUser();
  const challenge = await takeChallenge("auth");
  if (!challenge) throw new Error("Sesi passkey kedaluwarsa. Ulangi.");

  const admin = createAdminClient();
  const { data } = await admin
    .from("webauthn_credentials")
    .select("credential_id, public_key, counter, transports")
    .eq("user_id", user.id)
    .eq("credential_id", response.id)
    .maybeSingle();

  const row = data as CredRow | null;
  if (!row) {
    await writeAudit({
      actorId: user.id,
      aksi: "passkey_ditolak",
      entitas: "webauthn",
      alasan: "kredensial bukan milik akun ini",
    });
    throw new Error("Passkey ini bukan milik akun yang sedang login.");
  }

  const { rpID, origin } = await webAuthnContext();
  let verified;
  try {
    verified = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: row.credential_id,
        publicKey: new Uint8Array(Buffer.from(row.public_key, "base64url")),
        counter: Number(row.counter),
        transports: row.transports ?? undefined,
      },
    });
  } catch {
    await writeAudit({
      actorId: user.id,
      aksi: "passkey_ditolak",
      entitas: "webauthn",
      alasan: "verifikasi biometrik gagal",
    });
    throw new Error("Verifikasi passkey gagal.");
  }

  if (!verified.verified || !verified.authenticationInfo.userVerified) {
    await writeAudit({
      actorId: user.id,
      aksi: "passkey_ditolak",
      entitas: "webauthn",
      alasan: "verifikasi biometrik gagal",
    });
    throw new Error("Verifikasi passkey gagal.");
  }

  await admin
    .from("webauthn_credentials")
    .update({ counter: verified.authenticationInfo.newCounter })
    .eq("credential_id", row.credential_id);

  const exp = await openSigningSession(user.id);
  await writeAudit({
    actorId: user.id,
    aksi: "passkey_sesi_ttd",
    entitas: "webauthn",
    detail: { berlaku_sampai: new Date(exp).toISOString() },
  });
  return exp;
}
