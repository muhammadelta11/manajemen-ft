"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, X, Bell } from "lucide-react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** Event install hanya sekali — simpan agar tombol Pasang tetap ada setelah navigasi. */
let cachedInstallPrompt: BeforeInstallPromptEvent | null = null;

function isStandalone() {
  if (typeof window === "undefined") return false;
  const modes = ["standalone", "fullscreen", "minimal-ui", "window-controls-overlay"] as const;
  if (modes.some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches)) return true;
  return (
    "standalone" in navigator &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

function isMobileUa() {
  return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
}

function platformHint(): "ios" | "android" | "desktop" {
  const ua = navigator.userAgent;
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
  if (isIos && isSafari) return "ios";
  if (/android/i.test(ua) || isMobileUa()) return "android";
  return "desktop";
}

async function showInstallSystemNotification() {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return false;
  let perm = Notification.permission;
  if (perm === "default") {
    perm = await Notification.requestPermission();
  }
  if (perm !== "granted") return false;

  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification("Pasang Manajemen FT", {
    body: "Ketuk notifikasi ini, lalu tekan Pasang di layar.",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: "mft-install",
    renotify: true,
    data: { url: "/?install=1", action: "install" },
  });
  return true;
}

export function PwaRegister() {
  useEffect(() => {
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

/** Banner pasang app — muncul lagi setiap refresh / pindah halaman (HP & laptop). */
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
    if (isStandalone()) return;

    const onBip = (e: Event) => {
      e.preventDefault();
      cachedInstallPrompt = e as BeforeInstallPromptEvent;
      setDeferred(cachedInstallPrompt);
      setHint(null);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    if (cachedInstallPrompt) setDeferred(cachedInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  useEffect(() => {
    if (isStandalone()) {
      setVisible(false);
      return;
    }

    const fromInstallLink =
      wantInstall || (typeof window !== "undefined" && location.hash === "#install");
    setFocusInstall(fromInstallLink);

    const platform = platformHint();
    const delay = fromInstallLink ? 200 : platform === "ios" ? 600 : 500;
    const timer = window.setTimeout(() => {
      if (cachedInstallPrompt) {
        setDeferred(cachedInstallPrompt);
        setHint(null);
        setVisible(true);
        return;
      }
      // Chrome/Edge: tanpa beforeinstallprompt biasanya sudah terpasang — jangan suruh install lagi
      // (itu yang bikin app dobel). iOS & ?install=1 tetap tampilkan petunjuk.
      if (platform === "ios" || fromInstallLink) {
        setHint(platform);
        setVisible(true);
      } else {
        setVisible(false);
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [pathname, wantInstall]);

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
    const promptEvent = deferred ?? cachedInstallPrompt;
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") {
      cachedInstallPrompt = null;
      setDeferred(null);
    }
    dismiss();
  }

  async function remindViaNotification() {
    setNotifMsg(null);
    try {
      const ok = await showInstallSystemNotification();
      setNotifMsg(
        ok
          ? "Notifikasi terkirim. Ketuk notifikasi itu, lalu tekan Pasang di banner."
          : "Izinkan notifikasi dulu, atau pasang lewat tombol Pasang / menu browser.",
      );
    } catch {
      setNotifMsg("Browser menolak menampilkan notifikasi install.");
    }
  }

  if (!visible || isStandalone()) return null;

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
