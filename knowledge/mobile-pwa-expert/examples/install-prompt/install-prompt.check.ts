// Behaviour check for install-prompt.ts with a fake window (EventTarget) — no browser needed.
// Run: node install-prompt.check.ts   (Node 22 strips the types)
import assert from "node:assert/strict";
import { createInstallPrompt, IOS_HINT_KEY, type BeforeInstallPromptEvent, type InstallEnv } from "./install-prompt.ts";

function fakeEnv(ua: string, opts: { standalone?: boolean; touch?: number } = {}) {
  const target = new EventTarget();
  const store = new Map<string, string>();
  const env: InstallEnv = {
    win: {
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      matchMedia: ((q: string) => ({ matches: q === "(display-mode: standalone)" && !!opts.standalone })) as unknown as Window["matchMedia"],
    },
    nav: { userAgent: ua, maxTouchPoints: opts.touch ?? 0 },
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
  };
  return { env, target, store };
}

function fakeBip(outcome: "accepted" | "dismissed") {
  const e = new Event("beforeinstallprompt", { cancelable: true }) as BeforeInstallPromptEvent & { prompted: number };
  e.prompted = 0;
  Object.assign(e, {
    prompt: async () => void e.prompted++,
    userChoice: Promise.resolve({ outcome, platform: "web" }),
  });
  return e;
}

const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";
const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

// 1. Android/Chromium: nothing until the event, then a button; prompt() once; event consumed.
{
  const { env, target } = fakeEnv(ANDROID);
  const ip = createInstallPrompt(env);
  const seen: string[] = [];
  ip.onChange((ui) => seen.push(ui.kind));
  const evt = fakeBip("accepted");
  target.dispatchEvent(evt);
  assert.equal(evt.defaultPrevented, true, "preventDefault called");
  assert.deepEqual(ip.state(), { kind: "button" });
  assert.equal(await ip.promptInstall(), "accepted");
  assert.equal(evt.prompted, 1);
  assert.equal(await ip.promptInstall(), "unavailable", "event can be used only once");
  target.dispatchEvent(new Event("appinstalled"));
  assert.deepEqual(ip.state(), { kind: "none" });
  console.log("android: states", seen.join(" -> "));
}

// 2. Late subscriber still sees the button (replay on subscribe).
{
  const { env, target } = fakeEnv(ANDROID);
  const ip = createInstallPrompt(env);
  target.dispatchEvent(fakeBip("dismissed"));
  let first = "";
  ip.onChange((ui) => (first ||= ui.kind));
  assert.equal(first, "button");
  assert.equal(await ip.promptInstall(), "dismissed");
  console.log("late subscriber: first state", first);
}

// 3. iOS: no event ever fires; show the hint, per browser; dismissal persists.
{
  const { env, store } = fakeEnv(IPHONE_SAFARI);
  const ip = createInstallPrompt(env);
  assert.deepEqual(ip.state(), { kind: "ios-hint", browser: "safari" });
  ip.dismissIosHint();
  assert.equal(store.get(IOS_HINT_KEY), "1");
  assert.deepEqual(createInstallPrompt(env).state(), { kind: "none" }, "dismissal survives reload");
  assert.deepEqual(createInstallPrompt(fakeEnv(IPHONE_CHROME).env).state(), { kind: "ios-hint", browser: "other" });
  assert.deepEqual(createInstallPrompt(fakeEnv(IPAD_DESKTOP_UA, { touch: 5 }).env).state(), { kind: "ios-hint", browser: "safari" });
  assert.deepEqual(createInstallPrompt(fakeEnv(IPAD_DESKTOP_UA, { touch: 0 }).env).state(), { kind: "none" }, "real Mac");
  console.log("ios: hint shown, dismissal persisted, iPadOS detected");
}

// 4. Already installed (standalone): never show install UI.
{
  const { env, target } = fakeEnv(IPHONE_SAFARI, { standalone: true });
  const ip = createInstallPrompt(env);
  target.dispatchEvent(fakeBip("accepted"));
  assert.deepEqual(ip.state(), { kind: "none" });
  console.log("standalone: none");
}
console.log("PASS: install-prompt");
