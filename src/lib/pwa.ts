// Install + service-worker update helpers (no UI). Owner: mobile-pwa-expert. See docs/03 §1, §2, §5.
//
// Call `initPwa()` once, as early as possible (e.g. in src/main.tsx), so the
// `beforeinstallprompt` event is captured and the service worker is registered.

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export type InstallOutcome = "accepted" | "dismissed" | "unavailable";

export const IOS_HINT_STORAGE_KEY = "manna.iosInstallHint.dismissed";

type Listener = () => void;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const installListeners = new Set<Listener>();
const updateListeners = new Set<Listener>();
const offlineListeners = new Set<Listener>();
let updateWaiting = false;
let offlineReady = false;
let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;
let initialised = false;

const emit = (set: Set<Listener>) => {
  for (const cb of [...set]) {
    try {
      cb();
    } catch (err) {
      console.error(err);
    }
  }
};

const onBeforeInstallPrompt = (e: Event) => {
  e.preventDefault(); // hide Chrome's mini-infobar; we show our own button
  deferredPrompt = e as BeforeInstallPromptEvent;
  emit(installListeners);
};

const onAppInstalled = () => {
  deferredPrompt = null;
  emit(installListeners);
};

export interface InitPwaOptions {
  /** Register the service worker (default true; off in tests / dev). */
  registerServiceWorker?: boolean;
}

/** Wires install-prompt capture and SW registration. Idempotent. */
export function initPwa(opts: InitPwaOptions = {}): void {
  if (initialised || typeof window === "undefined") return;
  initialised = true;
  window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
  window.addEventListener("appinstalled", onAppInstalled);
  if (opts.registerServiceWorker ?? true) void registerServiceWorker();
}

async function registerServiceWorker(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    // Lazy: keeps workbox-window out of the critical path.
    const { registerSW } = await import("virtual:pwa-register");
    updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        updateWaiting = true;
        emit(updateListeners);
      },
      onOfflineReady() {
        offlineReady = true;
        emit(offlineListeners);
      },
      onRegisteredSW(_url, registration) {
        // Long-lived installed sessions: look for a new deploy hourly.
        if (registration) setInterval(() => void registration.update().catch(() => {}), 60 * 60 * 1000);
      },
    });
  } catch (err) {
    console.warn("Service worker registration failed", err);
  }
}

// ---------------------------------------------------------------------------
// Install (Chrome / Android / desktop Chromium)

export function canPromptInstall(): boolean {
  return deferredPrompt !== null;
}

/** Shows the native install dialog. Must be called from a user gesture. */
export async function promptInstall(): Promise<InstallOutcome> {
  const evt = deferredPrompt;
  if (!evt) return "unavailable";
  deferredPrompt = null; // a prompt event can be used only once
  emit(installListeners);
  try {
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    return outcome;
  } catch {
    return "unavailable";
  }
}

/** Notifies when `canPromptInstall()` may have changed. Returns an unsubscribe function. */
export function onInstallAvailabilityChange(cb: Listener): () => void {
  installListeners.add(cb);
  return () => installListeners.delete(cb);
}

// ---------------------------------------------------------------------------
// Platform detection

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
  try {
    return (
      window.matchMedia?.("(display-mode: standalone)").matches === true ||
      window.matchMedia?.("(display-mode: fullscreen)").matches === true
    );
  } catch {
    return false;
  }
}

/** Any iOS/iPadOS browser (all are WebKit). iPadOS reports a Mac UA, so check touch points. */
export function isIos(ua: string = navigator.userAgent, nav: Pick<Navigator, "platform" | "maxTouchPoints"> = navigator): boolean {
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return /Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1;
}

/** Safari proper on iOS (not Chrome/Firefox/Edge/Opera/Google app wrappers). */
export function isIosSafari(ua: string = navigator.userAgent, nav: Pick<Navigator, "platform" | "maxTouchPoints"> = navigator): boolean {
  return isIos(ua, nav) && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|YaBrowser|DuckDuckGo/i.test(ua);
}

/**
 * An iOS browser that offers Share → Add to Home Screen: Safari, and since iOS 16.4 also Chrome, Edge and Firefox.
 * In-app browsers and wrappers (Google app, Facebook, Instagram, etc.) don't, so no hint there.
 */
export function isIosInstallCapable(ua: string = navigator.userAgent, nav: Pick<Navigator, "platform" | "maxTouchPoints"> = navigator): boolean {
  if (!isIos(ua, nav)) return false;
  if (isIosSafari(ua, nav)) return true;
  const m = /(?:CriOS|EdgiOS|FxiOS)\/[\d.]+/.test(ua) ? /OS (\d+)_(\d+)/.exec(ua) : null;
  if (!m) return false;
  const major = Number(m[1]), minor = Number(m[2]);
  return major > 16 || (major === 16 && minor >= 4);
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // private mode / storage disabled
  }
}

/**
 * True when the one-time "Share → Add to Home Screen" hint should be shown:
 * an iOS browser that can add to the Home Screen, not already running as a Home Screen app, and not dismissed before.
 */
export function shouldShowIosInstallHint(): boolean {
  if (typeof window === "undefined") return false;
  return isIosInstallCapable() && !isStandalone() && readStorage(IOS_HINT_STORAGE_KEY) === null;
}

/** Records that the user dismissed (or acted on) the iOS hint, so it never shows again. */
export function dismissIosInstallHint(): void {
  try {
    localStorage.setItem(IOS_HINT_STORAGE_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Service-worker updates

/** Subscribes to "a new version is waiting". Fires immediately if one already is. */
export function onUpdateAvailable(cb: Listener): () => void {
  updateListeners.add(cb);
  if (updateWaiting) queueMicrotask(cb);
  return () => updateListeners.delete(cb);
}

/** Subscribes to "the app shell is cached and works offline". */
export function onOfflineReady(cb: Listener): () => void {
  offlineListeners.add(cb);
  if (offlineReady) queueMicrotask(cb);
  return () => offlineListeners.delete(cb);
}

export function isUpdateAvailable(): boolean {
  return updateWaiting;
}

/** Activates the waiting service worker and reloads the page. */
export async function applyUpdate(): Promise<void> {
  if (updateSW) await updateSW(true);
  else if (typeof location !== "undefined") location.reload();
}

/** Asks the browser not to evict our IndexedDB data (docs/03 §2). Best effort. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

/** Test-only: reset module state. */
export function __resetPwaForTests(): void {
  if (typeof window !== "undefined") {
    window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.removeEventListener("appinstalled", onAppInstalled);
  }
  deferredPrompt = null;
  installListeners.clear();
  updateListeners.clear();
  offlineListeners.clear();
  updateWaiting = false;
  offlineReady = false;
  updateSW = null;
  initialised = false;
}
