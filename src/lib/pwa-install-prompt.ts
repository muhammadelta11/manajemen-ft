/** Cache sebeluminstallprompt — satu sumber untuk dashboard & halaman publik. */

export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Listener = (event: BeforeInstallPromptEvent | null) => void;

let cached: BeforeInstallPromptEvent | null = null;
const listeners = new Set<Listener>();
let capturing = false;

export function isStandalonePwa() {
  if (typeof window === "undefined") return false;
  const modes = ["standalone", "fullscreen", "minimal-ui", "window-controls-overlay"] as const;
  if (modes.some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches)) return true;
  return (
    "standalone" in navigator &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function getCachedInstallPrompt() {
  return cached;
}

export function clearCachedInstallPrompt() {
  cached = null;
  for (const listener of listeners) listener(null);
}

function setCached(event: BeforeInstallPromptEvent | null) {
  cached = event;
  for (const listener of listeners) listener(event);
}

/** Panggil sekali di root agar BIP di publik & dashboard tidak hilang. */
export function startInstallPromptCapture() {
  if (typeof window === "undefined" || capturing) return;
  capturing = true;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    setCached(e as BeforeInstallPromptEvent);
  });
}

export function subscribeInstallPrompt(listener: Listener) {
  listeners.add(listener);
  listener(cached);
  return () => {
    listeners.delete(listener);
  };
}

export async function runInstallPrompt() {
  const event = cached;
  if (!event) return { outcome: "dismissed" as const };
  await event.prompt();
  const choice = await event.userChoice;
  clearCachedInstallPrompt();
  return choice;
}

export function installDeepLink(pathname = "/") {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${path}${path.includes("?") ? "&" : "?"}install=1`;
}

export function platformInstallHint(): "ios" | "android" | "desktop" {
  const ua = navigator.userAgent;
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
  if (isIos && isSafari) return "ios";
  if (/android|iphone|ipad|ipod|mobile/i.test(ua)) return "android";
  return "desktop";
}
