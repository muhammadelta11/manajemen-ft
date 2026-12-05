"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, X, Bell } from "lucide-react";
import {
  clearCachedInstallPrompt,
  getCachedInstallPrompt,
  installDeepLink,
  isStandalonePwa,
  platformInstallHint,
  runInstallPrompt,
  startInstallPromptCapture,
  subscribeInstallPrompt,
  type BeforeInstallPromptEvent,
} from "@/lib/pwa-install-prompt";

async function showInstallSystemNotification(pathname: string) {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return false;
  let perm = Notification.permission;
  if (perm === "default") {
    perm = await Notification.requestPermission();
  }
  if (perm !== "granted") return false;

  const url = installDeepLink(pathname);
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification("Pasang Manajemen FT", {
    body: "Ketuk di sini, lalu tekan Pasang — sama seperti di dashboard.",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: "mft-install",
    data: { url, action: "install" },
    // renotify + actions didukung runtime; belum di tipe DOM NotificationOptions
    ...({
      renotify: true,
      actions: [{ action: "install", title: "Pasang" }],
    } as NotificationOptions),
  });
  return true;
}

export function PwaRegister() {
  useEffect(() => {
    startInstallPromptCapture();

    if (!("serviceWorker" in navigator)) return;

    const host = location.hostname;
    const isLocal = host === "localhost" || host === "127.0.0.1";

    if (isLocal) {
      void navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const reg of regs) void reg.unregister();
      });
      if (typeof caches !== "undefined") {
        void caches.keys().then((keys) => {
          for (const key of keys) {
            if (key.startsWith("mft-shell")) void caches.delete(key);
          }
        });
      }
      return;
    }

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {
        /* ignore */
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}

/** Banner pasang app — perilaku sama di publik & dashboard. */
export function PwaInstallBanner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const wantInstall = searchParams.get("install") === "1";

  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [hint, setHint] = useState<"ios" | "android" | "desktop" | null>(null);
  const [notifMsg, setNotifMsg] = useState<string | null>(null);
  const [focusInstall, setFocusInstall] = useState(false);

  useEffect(() => {
    startInstallPromptCapture();
    if (isStandalonePwa()) return;
    return subscribeInstallPrompt((event) => {
      setDeferred(event);
      if (event) {
        setHint(null);
        setVisible(true);
      }
    });
  }, []);

  useEffect(() => {
    if (isStandalonePwa()) {
      setVisible(false);
      return;
    }

    // /kirim punya kartu Pasang inline — hindari dobel, kecuali dibuka dari notif install
    const fromInstallLink =
      wantInstall || (typeof window !== "undefined" && location.hash === "#install");
    setFocusInstall(fromInstallLink);

    if (pathname.startsWith("/kirim") && !fromInstallLink) {
      setVisible(false);
      return;
    }

    const platform = platformInstallHint();
    const delay = fromInstallLink ? 200 : platform === "ios" ? 600 : 400;
    const timer = window.setTimeout(() => {
      const promptEvent = getCachedInstallPrompt();
      if (promptEvent) {
        setDeferred(promptEvent);
        setHint(null);
        setVisible(true);
        return;
      }
      // Tanpa BIP: iOS / deep-link install tetap petunjuk; Chrome biasanya sudah terpasang
      if (platform === "ios" || fromInstallLink) {
        setHint(platform);
        setVisible(true);
      } else {
        setVisible(false);
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [pathname, wantInstall]);

  useEffect(() => {
    function onMessage(ev: MessageEvent) {
      if (ev.data?.type !== "mft-install-focus") return;
      if (isStandalonePwa()) return;
      setFocusInstall(true);
      const promptEvent = getCachedInstallPrompt();
      if (promptEvent) {
        setDeferred(promptEvent);
        setHint(null);
      } else {
        setHint(platformInstallHint());
      }
      setVisible(true);
    }
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, []);

  function dismiss() {
    setVisible(false);
    setFocusInstall(false);
    if (wantInstall) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("install");
      const q = params.toString();
      router.replace(q ? `${pathname}?${q}` : pathname);
    }
  }

  async function install() {
    const choice = await runInstallPrompt();
    if (choice.outcome === "accepted") {
      setDeferred(null);
    }
    dismiss();
  }

  async function remindViaNotification() {
    setNotifMsg(null);
    try {
      const ok = await showInstallSystemNotification(pathname || "/");
      setNotifMsg(
        ok
          ? "Notifikasi terkirim. Ketuk notifikasi itu, lalu tekan Pasang di banner."
          : "Izinkan notifikasi dulu, atau pasang lewat tombol Pasang / menu browser.",
      );
    } catch {
      setNotifMsg("Browser menolak menampilkan notifikasi install.");
    }
  }

  if (!visible || isStandalonePwa()) return null;

  const canOneTap = Boolean(deferred);
  const copy = canOneTap
    ? "Ketuk Pasang untuk memasang di HP atau laptop (seperti aplikasi)."
    : hint === "ios"
      ? "Di Safari: Share → Add to Home Screen."
      : hint === "desktop"
        ? "Di Chrome/Edge: ikon Install di bilah alamat, atau menu ⋮ → Install Manajemen FT…"
        : "Di Chrome: menu ⋮ → Install app / Tambahkan ke layar utama.";

  return (
    <div
      className={`mft-pwa-banner${focusInstall ? " is-focus" : ""}`}
      role="dialog"
      aria-label="Pasang aplikasi Manajemen FT"
    >
      <div className="mft-pwa-banner-copy">
        <strong>Pasang Manajemen FT</strong>
        <span>{copy}</span>
        {notifMsg ? <span className="mft-pwa-banner-note">{notifMsg}</span> : null}
        {!canOneTap ? (
          <span className="mft-pwa-banner-note">
            Catatan: browser tidak mengizinkan pasang 1 ketuk dari notifikasi sistem saja — perlu
            tekan Pasang di layar ini.
          </span>
        ) : null}
      </div>
      <div className="mft-pwa-banner-actions">
        {canOneTap ? (
          <button type="button" className="mft-pwa-install" onClick={() => void install()}>
            <Download size={16} />
            Pasang
          </button>
        ) : (
          <button
            type="button"
            className="mft-pwa-remind"
            onClick={() => void remindViaNotification()}
            title="Tampilkan notifikasi sistem"
          >
            <Bell size={16} />
            Notif
          </button>
        )}
        <button type="button" className="mft-pwa-dismiss" onClick={dismiss} aria-label="Tutup">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

export { clearCachedInstallPrompt, getCachedInstallPrompt, runInstallPrompt, isStandalonePwa };
