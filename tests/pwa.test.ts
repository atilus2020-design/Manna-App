import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const registerSW = vi.fn();
vi.mock("virtual:pwa-register", () => ({ registerSW }));

import {
  IOS_HINT_STORAGE_KEY,
  __resetPwaForTests,
  applyUpdate,
  canPromptInstall,
  dismissIosInstallHint,
  initPwa,
  isIos,
  isIosInstallCapable,
  isIosSafari,
  isStandalone,
  onInstallAvailabilityChange,
  onUpdateAvailable,
  promptInstall,
  shouldShowIosInstallHint,
} from "../src/lib/pwa";

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1",
  ipadOs: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36",
};

function setUA(ua: string, maxTouchPoints = 5) {
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: ua });
  Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: maxTouchPoints });
}

function setStandalone(on: boolean) {
  window.matchMedia = vi.fn((q: string) => ({ matches: on && q.includes("standalone"), media: q }) as MediaQueryList);
}

function fireBeforeInstallPrompt(outcome: "accepted" | "dismissed" = "accepted") {
  const evt = new Event("beforeinstallprompt", { cancelable: true }) as Event & Record<string, unknown>;
  evt.prompt = vi.fn().mockResolvedValue(undefined);
  evt.userChoice = Promise.resolve({ outcome, platform: "web" });
  window.dispatchEvent(evt);
  return evt;
}

beforeEach(() => {
  __resetPwaForTests();
  localStorage.clear();
  setStandalone(false);
  registerSW.mockReset();
});

afterEach(() => {
  delete (navigator as { standalone?: boolean }).standalone;
});

describe("install prompt", () => {
  it("captures beforeinstallprompt, prevents the mini-infobar and prompts once", async () => {
    initPwa({ registerServiceWorker: false });
    const changed = vi.fn();
    onInstallAvailabilityChange(changed);
    expect(canPromptInstall()).toBe(false);

    const evt = fireBeforeInstallPrompt("accepted");
    expect(evt.defaultPrevented).toBe(true);
    expect(canPromptInstall()).toBe(true);
    expect(changed).toHaveBeenCalled();

    await expect(promptInstall()).resolves.toBe("accepted");
    expect(evt.prompt).toHaveBeenCalledTimes(1);
    expect(canPromptInstall()).toBe(false);
    await expect(promptInstall()).resolves.toBe("unavailable");
  });

  it("clears the prompt after appinstalled", () => {
    initPwa({ registerServiceWorker: false });
    fireBeforeInstallPrompt();
    window.dispatchEvent(new Event("appinstalled"));
    expect(canPromptInstall()).toBe(false);
  });
});

describe("platform detection", () => {
  it("detects iOS Safari, iPadOS and excludes other browsers", () => {
    expect(isIosSafari(UA.iphoneSafari, { maxTouchPoints: 5 } as Navigator)).toBe(true);
    expect(isIosSafari(UA.iphoneChrome, { maxTouchPoints: 5 } as Navigator)).toBe(false);
    expect(isIos(UA.iphoneChrome, { maxTouchPoints: 5 } as Navigator)).toBe(true);
    expect(isIosSafari(UA.ipadOs, { maxTouchPoints: 5 } as Navigator)).toBe(true);
    expect(isIosSafari(UA.ipadOs, { maxTouchPoints: 0 } as Navigator)).toBe(false); // real Mac
    expect(isIosSafari(UA.android, { maxTouchPoints: 5 } as Navigator)).toBe(false);
  });

  it("treats Chrome/Edge/Firefox on iOS 16.4+ as install-capable, but not older iOS or in-app browsers", () => {
    const nav = { maxTouchPoints: 5 } as Navigator;
    const ios = (v: string, tail: string) =>
      `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;
    expect(isIosInstallCapable(UA.iphoneSafari, nav)).toBe(true);
    expect(isIosInstallCapable(ios("18_1", "CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1"), nav)).toBe(true);
    expect(isIosInstallCapable(ios("16_4", "FxiOS/133.0 Mobile/15E148 Safari/605.1.15"), nav)).toBe(true);
    expect(isIosInstallCapable(ios("17_0", "EdgiOS/131.0 Version/17.0 Mobile/15E148 Safari/604.1"), nav)).toBe(true);
    expect(isIosInstallCapable(ios("16_3", "CriOS/120.0 Mobile/15E148 Safari/604.1"), nav)).toBe(false);
    expect(isIosInstallCapable(ios("18_1", "Mobile/15E148 GSA/340.0 Safari/604.1"), nav)).toBe(false);
    expect(isIosInstallCapable(ios("18_1", "Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]"), nav)).toBe(false);
    expect(isIosInstallCapable(UA.android, nav)).toBe(false);
  });

  it("detects standalone via display-mode and navigator.standalone", () => {
    expect(isStandalone()).toBe(false);
    setStandalone(true);
    expect(isStandalone()).toBe(true);
    setStandalone(false);
    (navigator as { standalone?: boolean }).standalone = true;
    expect(isStandalone()).toBe(true);
  });
});

describe("iOS install hint", () => {
  it("shows on iOS Safari until dismissed, then never again", () => {
    setUA(UA.iphoneSafari);
    expect(shouldShowIosInstallHint()).toBe(true);
    expect(shouldShowIosInstallHint()).toBe(true); // still pending until dismissed
    dismissIosInstallHint();
    expect(localStorage.getItem(IOS_HINT_STORAGE_KEY)).not.toBeNull();
    expect(shouldShowIosInstallHint()).toBe(false);
  });

  it("does not show when already installed or on Android", () => {
    setUA(UA.iphoneSafari);
    setStandalone(true);
    expect(shouldShowIosInstallHint()).toBe(false);
    setStandalone(false);
    setUA(UA.android);
    expect(shouldShowIosInstallHint()).toBe(false);
  });
});

describe("service worker updates", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {} });
  });

  it("registers via virtual:pwa-register and surfaces onNeedRefresh", async () => {
    const updateSW = vi.fn().mockResolvedValue(undefined);
    let hooks: { onNeedRefresh?: () => void } = {};
    registerSW.mockImplementation((o) => {
      hooks = o;
      return updateSW;
    });
    const cb = vi.fn();
    onUpdateAvailable(cb);
    initPwa();
    await vi.waitFor(() => expect(registerSW).toHaveBeenCalledTimes(1));

    hooks.onNeedRefresh?.();
    expect(cb).toHaveBeenCalledTimes(1);

    // Late subscribers are told immediately.
    const late = vi.fn();
    onUpdateAvailable(late);
    await Promise.resolve();
    expect(late).toHaveBeenCalledTimes(1);

    await applyUpdate();
    expect(updateSW).toHaveBeenCalledWith(true);
  });

  it("initPwa is idempotent", async () => {
    registerSW.mockReturnValue(vi.fn());
    initPwa();
    initPwa();
    await vi.waitFor(() => expect(registerSW).toHaveBeenCalled());
    expect(registerSW).toHaveBeenCalledTimes(1);
  });
});
