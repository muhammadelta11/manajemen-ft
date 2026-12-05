"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { startRegistration, startAuthentication } from "@simplewebauthn/browser";
import { Lock, LockOpen } from "lucide-react";
import {
  beginPasskeyAssertAction,
  beginPasskeyRegisterAction,
  deletePasskeyAction,
  finishPasskeyAssertAction,
  finishPasskeyRegisterAction,
  lockPasskeySettingsAction,
  unlockPasskeySettingsAction,
} from "@/app/actions/webauthn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type PasskeyDevice = {
  id: string;
  name: string;
  createdAt?: string | null;
};

export function PasskeyRegister({
  devices,
  initiallyUnlocked = false,
}: {
  devices: PasskeyDevice[];
  initiallyUnlocked?: boolean;
}) {
  const [unlocked, setUnlocked] = useState(initiallyUnlocked);
  const [name, setName] = useState("Laptop pejabat");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function onUnlock() {
    setError(null);
    setInfo(null);
    start(async () => {
      try {
        if (!password.trim()) {
          setError("Masukkan kata sandi akun pejabat untuk membuka kunci.");
          return;
        }
        await unlockPasskeySettingsAction(password);
        setPassword("");
        setUnlocked(true);
        setInfo("Kunci dibuka (±5 menit). Anda bisa mendaftarkan atau menghapus passkey.");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal membuka kunci.");
      }
    });
  }

  function onLock() {
    setError(null);
    setInfo(null);
    start(async () => {
      try {
        await lockPasskeySettingsAction();
        setUnlocked(false);
        setInfo("Akses passkey dikunci kembali.");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal mengunci.");
      }
    });
  }

  function onRegister() {
    setError(null);
    setInfo(null);
    start(async () => {
      try {
        if (!unlocked) {
          setError("Akses membuat passkey terkunci. Buka kunci dengan kata sandi dulu.");
          return;
        }
        const options = await beginPasskeyRegisterAction();
        const att = await startRegistration({ optionsJSON: options });
        await finishPasskeyRegisterAction(name, att);
        setInfo("Passkey berhasil didaftarkan.");
        router.refresh();
      } catch (e) {
        const errName =
          e && typeof e === "object" && "name" in e ? String((e as { name: string }).name) : "";
        const msg = e instanceof Error ? e.message : String(e ?? "");
        if (/terkunci|kedaluwarsa|kata sandi/i.test(msg)) {
          setUnlocked(false);
        }
        if (errName === "NotAllowedError" || /timed out|not allowed/i.test(msg)) {
          setError(
            "Pendaftaran dibatalkan atau gagal. Gunakan HTTPS/domain yang sama saat daftar & pakai.",
          );
        } else {
          setError(msg || "Gagal mendaftarkan passkey.");
        }
      }
    });
  }

  function onDelete(id: string) {
    setError(null);
    setInfo(null);
    if (!unlocked) {
      setError("Akses kelola passkey terkunci. Buka kunci dengan kata sandi dulu.");
      return;
    }
    if (!window.confirm("Hapus passkey perangkat ini?")) return;
    start(async () => {
      try {
        await deletePasskeyAction(id);
        setInfo("Passkey dihapus.");
        router.refresh();
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Gagal menghapus passkey.";
        if (/terkunci|kedaluwarsa/i.test(msg)) setUnlocked(false);
        setError(msg);
      }
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-stone-600">
        <strong>Akses membuat passkey dikunci.</strong> Hanya pejabat yang tahu kata sandi akun yang
        bisa membuka kunci. Login sesi saja (misalnya oleh asisten) tidak cukup.
      </p>

      {!unlocked ? (
        <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-amber-950">
            <Lock className="h-4 w-4 shrink-0" aria-hidden />
            <p className="text-sm font-semibold">Terkunci — masukkan kata sandi akun pejabat</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="passkey-unlock-password">Kata sandi</Label>
            <Input
              id="passkey-unlock-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Kata sandi login Dekan"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onUnlock();
                }
              }}
            />
          </div>
          <Button type="button" onClick={onUnlock} disabled={pending}>
            {pending ? "Memeriksa…" : "Buka kunci"}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2">
          <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
            <LockOpen className="h-4 w-4" aria-hidden />
            Kunci terbuka — kelola passkey diizinkan
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={onLock} disabled={pending}>
            Kunci lagi
          </Button>
        </div>
      )}

      <div className={`space-y-2 ${unlocked ? "" : "pointer-events-none opacity-50"}`}>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-stone-500">
          Passkey terdaftar ({devices.length})
        </p>
        {devices.length ? (
          <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {devices.map((d) => (
              <li key={d.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-3">
                <div>
                  <p className="font-medium text-stone-900">{d.name}</p>
                  {d.createdAt ? (
                    <p className="text-xs text-stone-500">
                      Didaftar{" "}
                      {new Date(d.createdAt).toLocaleString("id-ID", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </p>
                  ) : null}
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={pending || !unlocked}
                  onClick={() => onDelete(d.id)}
                >
                  Hapus
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-600">
            Belum ada passkey. Buka kunci, lalu daftarkan di perangkat pejabat.
          </p>
        )}
      </div>

      <div className={`space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3 ${unlocked ? "" : "pointer-events-none opacity-50"}`}>
        <p className="text-sm font-semibold text-stone-800">Daftarkan passkey baru</p>
        <div className="space-y-1.5">
          <Label htmlFor="passkey-device">Nama perangkat</Label>
          <Input
            id="passkey-device"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Laptop pejabat / iPhone Dekan"
            autoComplete="off"
            disabled={!unlocked}
          />
        </div>
        <Button type="button" onClick={onRegister} disabled={pending || !unlocked}>
          {pending ? "Menunggu perangkat…" : "Daftarkan passkey"}
        </Button>
      </div>

      {info ? <p className="text-sm text-emerald-800">{info}</p> : null}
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
    const errName =
      e && typeof e === "object" && "name" in e ? String((e as { name: string }).name) : "";
    const msg = e instanceof Error ? e.message : String(e ?? "");
    if (
      errName === "NotAllowedError" ||
      /timed out|not allowed|NotAllowedError|privacy-considerations/i.test(msg)
    ) {
      return (
        "Passkey dibatalkan, kedaluwarsa, atau tidak cocok dengan domain ini. " +
        "Daftarkan ulang di Pengaturan → Passkey pada domain yang sama."
      );
    }
    if (errName === "InvalidStateError" || /already registered|excludeCredentials/i.test(msg)) {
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
        Passkey belum terdaftar. Di Pengaturan, buka kunci dengan kata sandi pejabat, lalu daftarkan
        passkey di perangkat pribadi.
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
            Login saja tidak cukup. Pejabat harus mengonfirmasi di perangkat yang menyimpan passkey.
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
