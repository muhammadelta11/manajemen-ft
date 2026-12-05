"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "mft_pwa_dismissed";

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari
    ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

function isMobileUa() {
  return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
}

export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    const host = location.hostname;
    const isLocal = host === "localhost" || host === "127.0.0.1";

    // Di local: jangan pasang SW (sering bikin refresh loop dengan Next HMR).
    // Bersihkan SW lama bila masih terpasang dari uji sebelumnya.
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

/** Banner rekomendasi pasang aplikasi — login, publik, dan area pejabat. */
export function PwaInstallBanner() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [hint, setHint] = useState<"ios" | "android" | null>(null);

  useEffect(() => {
    if (isStandalone()) return;
    if (sessionStorage.getItem(DISMISS_KEY) === "1") return;

    const ua = navigator.userAgent;
    const isIos = /iphone|ipad|ipod/i.test(ua);
    const isAndroid = /android/i.test(ua);
    const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);

    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setHint(null);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", onBip);

    // Di HP: tampilkan rekomendasi meski browser belum fire beforeinstallprompt
    // (login/publik sering belum memenuhi kriteria install Chrome).
    let timer: number | undefined;
    if (isIos && isSafari) {
      timer = window.setTimeout(() => {
        setHint("ios");
        setVisible(true);
      }, 1200);
    } else if (isAndroid || isMobileUa()) {
      timer = window.setTimeout(() => {
        setHint(isAndroid ? "android" : "android");
        setVisible(true);
      }, 1400);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  function dismiss() {
    sessionStorage.setItem(DISMISS_KEY, "1");
    setVisible(false);
    setHint(null);
    setDeferred(null);
  }

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    dismiss();
  }

  if (!visible) return null;

  const copy = deferred
    ? "Pasang ke perangkat agar dibuka lebih cepat, tanpa bilah browser."
    : hint === "ios"
      ? "Di Safari: Share → Add to Home Screen untuk akses cepat seperti aplikasi."
      : "Di Chrome: menu ⋮ → Install app / Tambahkan ke layar utama.";

  return (
    <div className="mft-pwa-banner" role="dialog" aria-label="Pasang aplikasi Manajemen FT">
      <div className="mft-pwa-banner-copy">
        <strong>Pasang Manajemen FT</strong>
        <span>{copy}</span>
      </div>
      <div className="mft-pwa-banner-actions">
        {deferred ? (
          <button type="button" className="mft-pwa-install" onClick={() => void install()}>
            <Download size={16} />
            Pasang
          </button>
        ) : null}
        <button type="button" className="mft-pwa-dismiss" onClick={dismiss} aria-label="Tutup">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
