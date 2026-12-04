"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { startRegistration, startAuthentication } from "@simplewebauthn/browser";
import {
  beginPasskeyAssertAction,
  beginPasskeyRegisterAction,
  finishPasskeyAssertAction,
  finishPasskeyRegisterAction,
} from "@/app/actions/webauthn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function PasskeyRegister({ devices }: { devices: { id: string; name: string }[] }) {
  const [name, setName] = useState("Laptop pejabat");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function onRegister() {
    setError(null);
    start(async () => {
      try {
        const options = await beginPasskeyRegisterAction();
        const att = await startRegistration({ optionsJSON: options });
        await finishPasskeyRegisterAction(name, att);
        router.refresh();
      } catch (e) {
        const name = e && typeof e === "object" && "name" in e ? String((e as { name: string }).name) : "";
        const msg = e instanceof Error ? e.message : String(e ?? "");
        if (name === "NotAllowedError" || /timed out|not allowed/i.test(msg)) {
          setError(
            "Pendaftaran dibatalkan atau gagal. Gunakan HTTPS/domain produksi yang sama saat daftar & pakai, dan jangan tunda konfirmasi Windows Hello.",
          );
        } else {
          setError(msg || "Gagal mendaftarkan passkey.");
        }
      }
    });
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-600">
        Daftarkan passkey di perangkat pribadi pejabat (laptop atau ponsel). Jangan mendaftarkan di
        komputer bersama. Kunci privat tidak pernah meninggalkan perangkat itu.
      </p>
      {devices.length ? (
        <ul className="text-sm text-stone-700">
          {devices.map((d) => (
            <li key={d.id}>• {d.name}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-amber-800">Belum ada passkey. Tanda tangan belum bisa dilakukan.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} className="max-w-xs" />
        <Button type="button" onClick={onRegister} disabled={pending}>
          {pending ? "Menunggu perangkat…" : "Daftarkan passkey"}
        </Button>
      </div>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
    </div>
  );
}

export function PasskeyUnlock({
  hasCredential,
  expiresAt,
}: {
  hasCredential: boolean;
  expiresAt: number | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const open = expiresAt != null && expiresAt > Date.now();

  function explainPasskeyError(e: unknown): string {
    const name = e && typeof e === "object" && "name" in e ? String((e as { name: string }).name) : "";
    const msg = e instanceof Error ? e.message : String(e ?? "");
    if (
      name === "NotAllowedError" ||
      /timed out|not allowed|NotAllowedError|privacy-considerations/i.test(msg)
    ) {
      return (
        "Passkey dibatalkan, kedaluwarsa, atau tidak cocok dengan domain ini. " +
        "Daftarkan ulang di Pengaturan → Passkey pada domain yang sama (lokal dan Vercel beda). " +
        "Pastikan Windows Hello/sidik jari aktif, lalu coba lagi segera setelah mengklik tombol."
      );
    }
    if (name === "InvalidStateError" || /already registered|excludeCredentials/i.test(msg)) {
      return "Passkey sudah terdaftar di perangkat ini. Langsung konfirmasi, atau hapus dulu di Pengaturan.";
    }
    return msg || "Verifikasi passkey gagal.";
  }

  function onUnlock() {
    setError(null);
    start(async () => {
      try {
        const options = await beginPasskeyAssertAction();
        const asse = await startAuthentication({ optionsJSON: options });
        await finishPasskeyAssertAction(asse);
        router.refresh();
      } catch (e) {
        setError(explainPasskeyError(e));
      }
    });
  }

  if (!hasCredential) {
    return (
      <p className="mt-3 text-sm text-amber-800">
        Passkey belum terdaftar. Buka Pengaturan di perangkat pejabat, daftarkan passkey, lalu kembali
        ke surat ini.
      </p>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      {open ? (
        <p className="text-sm text-emerald-800">
          Sesi tanda tangan aktif sampai{" "}
          {new Date(expiresAt!).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}.
          Surat lain bisa ditandatangani tanpa konfirmasi ulang.
        </p>
      ) : (
        <>
          <p className="text-sm text-stone-600">
            Login saja tidak cukup. Pejabat harus mengonfirmasi di perangkat yang menyimpan passkey
            (sidik jari, Windows Hello, atau ponsel). Berlaku 15 menit.
          </p>
          <Button type="button" onClick={onUnlock} disabled={pending}>
            {pending ? "Menunggu perangkat…" : "Konfirmasi passkey pejabat"}
          </Button>
        </>
      )}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
