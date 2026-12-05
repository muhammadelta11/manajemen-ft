"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, Loader2, Send } from "lucide-react";
import {
  getPushPublicKeyAction,
  removePushSubscriptionAction,
  savePushSubscriptionAction,
  sendTestPushAction,
} from "@/app/actions/push";
import { Button } from "@/components/ui/button";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

function pesanPushError(err: unknown): string {
  const raw =
    err instanceof Error
      ? `${err.name}: ${err.message}`
      : typeof err === "string"
        ? err
        : "Gagal mengaktifkan push.";
  const text = raw.toLowerCase();
  if (
    text.includes("push service not available") ||
    text.includes("registration failed") ||
    text.includes("aborterror")
  ) {
    return "Layanan push browser tidak tersedia di perangkat ini. Di iPhone: pasang ke Layar Utama dulu, lalu aktifkan dari dalam app.";
  }
  if (text.includes("denied") || text.includes("permission")) {
    return "Izin notifikasi ditolak. Di HP: Pengaturan situs → Notifikasi → Izinkan.";
  }
  if (text.includes("vapid") || text.includes("applicationServerkey")) {
    return "Kunci VAPID tidak valid. Periksa NEXT_PUBLIC_VAPID_PUBLIC_KEY di Vercel.";
  }
  return err instanceof Error ? err.message : "Gagal mengaktifkan push.";
}

async function ensureServiceWorker() {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing?.active) return existing;
  return navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
}

async function subscribeAndSave(publicKey: string) {
  await ensureServiceWorker();
  const reg = await navigator.serviceWorker.ready;

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error("Browser tidak mengembalikan data langganan push yang lengkap.");
  }

  const result = await savePushSubscriptionAction({
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    userAgent: navigator.userAgent,
  });
  if (result.error) throw new Error(result.error);

  return reg;
}

export function PushEnableCard({ compact = false }: { compact?: boolean }) {
  const [supported, setSupported] = useState(true);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [iosNeedInstall, setIosNeedInstall] = useState(false);
  const [publicKey, setPublicKey] = useState(
    () => process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "",
  );
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const ok =
      typeof window !== "undefined" &&
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window;
    setSupported(ok);
    setReady(true);
    if (!ok) {
      if (isIos() && !isStandalone()) setIosNeedInstall(true);
      return;
    }

    if (isIos() && !isStandalone()) {
      setIosNeedInstall(true);
    }

    setPermission(Notification.permission);

    void getPushPublicKeyAction()
      .then((r) => {
        setConfigured(r.configured);
        if (r.publicKey) setPublicKey(r.publicKey);
      })
      .catch(() => setConfigured(false));

    // Sinkron ulang ke server jika izin sudah granted (sering di HP: lokal aktif, DB belum)
    void (async () => {
      try {
        await ensureServiceWorker();
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        setSubscribed(Boolean(sub));
        if (Notification.permission === "granted" && sub) {
          const key =
            process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ||
            (await getPushPublicKeyAction()).publicKey;
          if (key) {
            await subscribeAndSave(key);
            setSubscribed(true);
          }
        }
      } catch {
        setSubscribed(false);
      }
    })();
  }, []);

  function enable() {
    setMessage(null);
    start(() => {
      void (async () => {
        try {
          if (isIos() && !isStandalone()) {
            setMessage(
              "Di iPhone: pasang app ke Layar Utama dulu (Share → Add to Home Screen), buka dari ikon itu, lalu aktifkan notifikasi di sini.",
            );
            return;
          }

          const key = publicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
          if (!key) {
            setMessage(
              "VAPID public key belum di-set. Tambahkan NEXT_PUBLIC_VAPID_PUBLIC_KEY di Vercel lalu redeploy.",
            );
            return;
          }
          if (!window.isSecureContext && location.hostname !== "localhost") {
            setMessage("Web Push membutuhkan HTTPS.");
            return;
          }

          const perm =
            Notification.permission === "granted"
              ? "granted"
              : await Notification.requestPermission();
          setPermission(perm);
          if (perm !== "granted") {
            setMessage("Izin notifikasi ditolak. Cek pengaturan situs di HP.");
            return;
          }

          const reg = await subscribeAndSave(key);
          setSubscribed(true);
          setConfigured(true);
          setMessage("Notifikasi web push aktif di perangkat ini.");

          try {
            await reg.showNotification("Notifikasi aktif", {
              body: "Siap. Pemberitahuan surat akan muncul di sini.",
              icon: "/icons/icon-192.png",
              tag: `mft-setup-${Date.now()}`,
              data: { url: "/notifikasi" },
            });
          } catch {
            /* ignore */
          }
        } catch (err) {
          setSubscribed(false);
          setMessage(pesanPushError(err));
        }
      })();
    });
  }

  function disable() {
    setMessage(null);
    start(() => {
      void (async () => {
        try {
          const reg = await navigator.serviceWorker.ready;
          const sub = await reg.pushManager.getSubscription();
          if (sub) {
            await removePushSubscriptionAction(sub.endpoint);
            await sub.unsubscribe().catch(() => undefined);
          }
          setSubscribed(false);
          setMessage("Notifikasi web push dimatikan.");
        } catch (err) {
          setMessage(pesanPushError(err));
        }
      })();
    });
  }

  function testPush() {
    setMessage(null);
    start(() => {
      void (async () => {
        try {
          // Pastikan langganan perangkat ini tersimpan sebelum uji
          const key = publicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
          if (key && Notification.permission === "granted") {
            await subscribeAndSave(key);
            setSubscribed(true);
          }
          const res = await sendTestPushAction();
          if (res.error) {
            setMessage(res.error);
            return;
          }
          setMessage(
            `Push uji terkirim ke ${res.sent} perangkat (dari ${res.devices}). Tutup app sebentar, cek nampan notifikasi HP.`,
          );
        } catch (err) {
          setMessage(pesanPushError(err));
        }
      })();
    });
  }

  if (!ready) {
    return (
      <div id="push" className="space-y-3">
        <Button type="button" disabled>
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat…
        </Button>
      </div>
    );
  }

  if (!supported) {
    return (
      <div id="push" className="space-y-2">
        <p className="text-sm text-[var(--muted)]">
          {iosNeedInstall
            ? "Di iPhone, pasang Manajemen FT ke Layar Utama dulu, lalu buka dari ikon app untuk mengaktifkan notifikasi."
            : "Browser ini tidak mendukung Web Push. Pakai Chrome/Edge (Android) atau PWA terpasang (iPhone)."}
        </p>
      </div>
    );
  }

  return (
    <div id="push" className="space-y-3">
      {!compact ? (
        <p className="text-sm text-[var(--muted)]">
          Aktifkan di setiap perangkat (HP dan laptop terpisah). Di iPhone harus dari app yang
          terpasang di Layar Utama.
          {permission === "granted" && subscribed ? " Status: aktif di perangkat ini." : null}
        </p>
      ) : null}
      {iosNeedInstall ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          iPhone: Share → Add to Home Screen, buka dari ikon, lalu aktifkan notifikasi di sini.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {!subscribed ? (
          <Button type="button" onClick={enable} disabled={pending} size={compact ? "sm" : "default"}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
            Aktifkan notifikasi push
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={disable}
              disabled={pending}
              size={compact ? "sm" : "default"}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellOff className="h-4 w-4" />}
              Matikan push
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={testPush}
              disabled={pending}
              size={compact ? "sm" : "default"}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Uji push
            </Button>
          </>
        )}
      </div>
      {!publicKey && !configured ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Env VAPID belum terpasang di server. Isi NEXT_PUBLIC_VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY di
          Vercel, lalu Redeploy.
        </p>
      ) : null}
      {message ? (
        <p className="rounded-xl border border-[var(--line)] bg-[var(--mist)] px-3 py-2 text-sm">
          {message}
        </p>
      ) : null}
    </div>
  );
}
