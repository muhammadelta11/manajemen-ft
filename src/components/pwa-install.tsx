"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, X } from "lucide-react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** Event install hanya sekali — simpan agar tombol Pasang tetap ada setelah navigasi. */
let cachedInstallPrompt: BeforeInstallPromptEvent | null = null;

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator &&
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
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
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [hint, setHint] = useState<"ios" | "android" | "desktop" | null>(null);

  // Tangkap beforeinstallprompt sekali (global)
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
    if (cachedInstallPrompt) {
      setDeferred(cachedInstallPrompt);
    }
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  // Setiap navigasi / mount: tampilkan lagi (kecuali sudah mode aplikasi)
  useEffect(() => {
    if (isStandalone()) {
      setVisible(false);
      return;
    }

    const platform = platformHint();
    const delay = platform === "ios" ? 600 : platform === "desktop" ? 700 : 500;
    const timer = window.setTimeout(() => {
      if (cachedInstallPrompt) {
        setDeferred(cachedInstallPrompt);
        setHint(null);
      } else {
        setHint(platform);
      }
      setVisible(true);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [pathname]);

  function dismiss() {
    // Hanya tutup tampilan ini — refresh / pindah halaman akan muncul lagi
    setVisible(false);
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
    setVisible(false);
  }

  if (!visible || isStandalone()) return null;

  const copy = deferred
    ? "Pasang di HP atau laptop agar dibuka seperti aplikasi, tanpa bilah browser."
    : hint === "ios"
      ? "Di Safari: Share → Add to Home Screen."
      : hint === "desktop"
        ? "Di Chrome/Edge: ikon Install di bilah alamat, atau menu ⋮ → Install Manajemen FT…"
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
