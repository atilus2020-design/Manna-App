// Install-prompt helper: a custom "Install" button on Chromium (beforeinstallprompt)
// and an "Add to Home Screen" hint on iOS/iPadOS, where no prompt API exists.
// Sources: web.dev Learn PWA "Installation prompt" + "Installation", MDN
// "Making PWAs installable". Framework-free; the UI subscribes to `onChange`.
//
// Everything is injected (window, navigator, storage) so it can be tested
// without a browser. Manna's production version is src/lib/pwa.ts.

/** Not in lib.dom.d.ts (non-standard, Chromium only), so declare the bits we use. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export type InstallUi =
  | { kind: "none" } // already installed, unsupported, or user dismissed the hint
  | { kind: "button" } // Chromium: show our own Install button
  | { kind: "ios-hint"; browser: "safari" | "other" }; // iOS: show Share > Add to Home Screen steps

export type InstallOutcome = "accepted" | "dismissed" | "unavailable";

export interface InstallEnv {
  win: Pick<Window, "addEventListener" | "removeEventListener" | "matchMedia">;
  nav: { userAgent: string; maxTouchPoints?: number; standalone?: boolean };
  storage?: Pick<Storage, "getItem" | "setItem">;
}

export const IOS_HINT_KEY = "manna.iosInstallHint.dismissed";

/** iPhone/iPod/iPad, plus iPadOS 13+ which reports a Mac UA but has touch. */
export function isIos(nav: InstallEnv["nav"]): boolean {
  return /iPhone|iPad|iPod/i.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1);
}

/** Installed apps run in standalone (iOS also exposes navigator.standalone). */
export function isStandalone(env: InstallEnv): boolean {
  if (env.nav.standalone === true) return true;
  return env.win.matchMedia("(display-mode: standalone)").matches || env.win.matchMedia("(display-mode: fullscreen)").matches;
}

export function createInstallPrompt(env: InstallEnv) {
  let deferred: BeforeInstallPromptEvent | null = null;
  let installed = false;
  const listeners = new Set<(ui: InstallUi) => void>();

  const state = (): InstallUi => {
    if (installed || isStandalone(env)) return { kind: "none" };
    if (deferred) return { kind: "button" };
    if (isIos(env.nav) && env.storage?.getItem(IOS_HINT_KEY) !== "1") {
      // MDN: iOS 16.4+ can add from the Share menu in Safari, Chrome, Edge, Firefox and Orion;
      // iOS 16.3 and earlier only in Safari. Return the browser so the UI can word the steps for it.
      const other = /CriOS|FxiOS|EdgiOS/.test(env.nav.userAgent);
      return { kind: "ios-hint", browser: other ? "other" : "safari" };
    }
    return { kind: "none" };
  };
  const emit = () => {
    const ui = state();
    for (const l of [...listeners]) l(ui);
  };

  const onBip = (e: Event) => {
    e.preventDefault(); // suppress Chrome's mini-infobar; we show our own button later
    deferred = e as BeforeInstallPromptEvent;
    emit();
  };
  const onInstalled = () => {
    installed = true;
    deferred = null;
    emit();
  };
  env.win.addEventListener("beforeinstallprompt", onBip);
  env.win.addEventListener("appinstalled", onInstalled);

  return {
    state,
    onChange(fn: (ui: InstallUi) => void): () => void {
      listeners.add(fn);
      fn(state()); // replay current state so a late subscriber never misses an event
      return () => listeners.delete(fn);
    },
    /** Call from a click handler. The saved event can be used only once. */
    async promptInstall(): Promise<InstallOutcome> {
      const evt = deferred;
      if (!evt) return "unavailable";
      deferred = null;
      emit();
      try {
        await evt.prompt();
        return (await evt.userChoice).outcome;
      } catch {
        return "unavailable";
      }
    },
    dismissIosHint(): void {
      env.storage?.setItem(IOS_HINT_KEY, "1");
      emit();
    },
    destroy(): void {
      env.win.removeEventListener("beforeinstallprompt", onBip);
      env.win.removeEventListener("appinstalled", onInstalled);
      listeners.clear();
    },
  };
}
