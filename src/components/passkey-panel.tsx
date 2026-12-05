"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { startRegistration, startAuthentication } from "@simplewebauthn/browser";
import {
  beginPasskeyAssertAction,
  beginPasskeyRegisterAction,
  deletePasskeyAction,
  finishPasskeyAssertAction,
  finishPasskeyRegisterAction,
} from "@/app/actions/webauthn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type PasskeyDevice = {
  id: string;
  name: string;
  createdAt?: string | null;
};

export function PasskeyRegister({ devices }: { devices: PasskeyDevice[] }) {
  const [name, setName] = useState("Laptop pejabat");
  const [password, setPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function onRegister() {
    setError(null);
    setInfo(null);
    start(async () => {
      try {
        if (!password.trim()) {
          setError("Masukkan kata sandi akun Dekan sebelum mendaftarkan passkey.");
          return;
        }
        const options = await beginPasskeyRegisterAction(password);
        const att = await startRegistration({ optionsJSON: options });
        await finishPasskeyRegisterAction(name, att);
        setPassword("");
        setInfo("Passkey berhasil didaftarkan.");
        router.refresh();
      } catch (e) {
        const errName =
          e && typeof e === "object" && "name" in e ? String((e as { name: string }).name) : "";
        const msg = e instanceof Error ? e.message : String(e ?? "");
        if (errName === "NotAllowedError" || /timed out|not allowed/i.test(msg)) {
          setError(
            "Pendaftaran dibatalkan atau gagal. Gunakan HTTPS/domain yang sama saat daftar & pakai, dan jangan tunda konfirmasi biometrik.",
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
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id);
      setDeletePassword("");
      return;
    }
    start(async () => {
      try {
        if (!deletePassword.trim()) {
          setError("Masukkan kata sandi untuk menghapus passkey.");
          return;
        }
        await deletePasskeyAction(id, deletePassword);
        setPendingDeleteId(null);
        setDeletePassword("");
        setInfo("Passkey dihapus.");
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal menghapus passkey.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-stone-600">
        Passkey hanya untuk perangkat pribadi pejabat. Mendaftar atau menghapus wajib konfirmasi{" "}
        <strong>kata sandi akun</strong> — agar asisten yang hanya punya sesi login tidak bisa menambah
        passkey sendiri.
      </p>

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-stone-500">
          Passkey terdaftar ({devices.length})
        </p>
        {devices.length ? (
          <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {devices.map((d) => (
              <li key={d.id} className="space-y-2 px-3 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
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
                    disabled={pending}
                    onClick={() => onDelete(d.id)}
                  >
                    {pendingDeleteId === d.id ? "Konfirmasi hapus" : "Hapus"}
                  </Button>
                </div>
                {pendingDeleteId === d.id ? (
                  <div className="flex flex-wrap items-end gap-2 rounded-lg bg-rose-50 p-2">
                    <div className="min-w-[12rem] flex-1 space-y-1">
                      <Label htmlFor={`del-pw-${d.id}`} className="text-xs text-rose-900">
                        Kata sandi akun untuk menghapus
                      </Label>
                      <Input
                        id={`del-pw-${d.id}`}
                        type="password"
                        autoComplete="current-password"
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        placeholder="Kata sandi login"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={pending}
                      onClick={() => {
                        setPendingDeleteId(null);
                        setDeletePassword("");
                      }}
                    >
                      Batal
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Belum ada passkey. Tanda tangan digital belum bisa dilakukan.
          </p>
        )}
      </div>

      <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
        <p className="text-sm font-semibold text-stone-800">Daftarkan passkey baru</p>
        <div className="space-y-1.5">
          <Label htmlFor="passkey-device">Nama perangkat</Label>
          <Input
            id="passkey-device"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Laptop pejabat / iPhone Dekan"
            autoComplete="off"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="passkey-password">Kata sandi akun (wajib)</Label>
          <Input
            id="passkey-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Kata sandi login Dekan"
          />
        </div>
        <Button type="button" onClick={onRegister} disabled={pending}>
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
        "Daftarkan ulang di Pengaturan → Passkey pada domain yang sama (lokal dan Vercel beda). " +
        "Pastikan Windows Hello/sidik jari aktif, lalu coba lagi segera setelah mengklik tombol."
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
        Passkey belum terdaftar. Buka Pengaturan di perangkat pejabat, daftarkan passkey (dengan kata
        sandi), lalu kembali ke surat ini.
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
