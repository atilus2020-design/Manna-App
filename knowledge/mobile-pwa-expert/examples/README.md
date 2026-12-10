# mobile-pwa-expert: worked examples

All three were run on 2026-12-10 in the scratchpad copy (`/tmp/.../scratchpad/mobile-pwa-expert/`), with the repo's `node_modules` (Node v22.23.5, TypeScript 7.0.2, Playwright 1.63 Chromium). Nothing here is imported by `src/` or `tests/`.

## 1. `manifest/`: a valid manifest and an installability checker
- `manifest.webmanifest`: Manna-style manifest that meets Chrome's install criteria (docs/01).
- `bad.webmanifest`: a deliberately broken one (no usable 512 icon, `display: browser`, `prefer_related_applications: true`, start_url outside scope).
- `validate-manifest.mjs`: plain Node, no deps. Errors on the Chromium-required members and warns on the platform extras (maskable, iOS display fallback, Android description/screenshots, `type`, `id`, scope).

Verified with:
```
$ node validate-manifest.mjs manifest.webmanifest; echo exit=$?
warn   no `description` + `screenshots`: Chrome on Android shows the small install UI instead of the richer dialog
OK: manifest.webmanifest meets the checked install criteria
exit=0
$ node validate-manifest.mjs bad.webmanifest; echo exit=$?
ERROR  needs a 512x512 icon (purpose any)
ERROR  `display` (or a `display_override` entry) must be one of fullscreen, standalone, minimal-ui, window-controls-overlay; got "browser"
ERROR  `prefer_related_applications` must be false or absent
warn   icons[1] purpose "fizzbuzz" has no valid keyword, so browsers ignore this icon
...
warn   start_url https://example.com/app/ is outside scope https://example.com/other/; keep start_url inside scope
FAIL: 3 error(s) in bad.webmanifest
exit=1
$ node validate-manifest.mjs /home/user/Manna-App/dist/manifest.webmanifest; echo exit=$?
warn   no `description` + `screenshots`: ...
OK: /home/user/Manna-App/dist/manifest.webmanifest meets the checked install criteria
exit=0
```
Result: **pass** (good manifest and the real built manifest pass; the bad one fails with the expected 3 errors).

## 2. `sw-offline/`: cache-first static + network-first API, proven offline in Chromium
- `public/sw.js`: hand-written SW. Precaches the shell on `install`, deletes old caches on `activate`, uses **cache-first** for same-origin static files (navigations fall back to `/index.html`), uses **network-first** for `/api/*` (stores 200s, falls back to cache tagged `x-sw-source: cache`, else returns a 503 JSON).
- `offline-reload.check.mjs`: starts a Node static server on `127.0.0.1` (a secure context), loads the page in Playwright Chromium (`chromium.launch()` with no options), reloads once online, then **closes the server and** calls `context.setOffline(true)`, reloads, and asserts the title, the cached CSS colour, the last API value (from cache) and the 503 fallback.
- Note: this demonstrates the brief's "network-first for API". In Manna, same-origin `/api/*` (Netlify Functions) is **NetworkOnly** by rule. Use the network-first pattern for things like OFF search, as `vite.config.ts` does.

Verified with:
```
$ NODE_PATH=/home/user/Manna-App/node_modules node offline-reload.check.mjs
1. SW active and controlling: true
2. online reload: api = 1002 source = network
3. offline reload: title = "Offline-ready shell" colour = rgb(36, 97, 63) api = 1002 source = cache
4. uncached API offline: { status: 503, source: 'sw-offline-fallback' }
PASS: offline reload works
```
Result: **pass**. Negative control: with SW registration removed, the same script fails at the offline reload with `page.reload: net::ERR_INTERNET_DISCONNECTED`, so the check really depends on the SW.

## 3. `install-prompt/`: beforeinstallprompt + iOS hint helper (TypeScript)
- `install-prompt.ts`: `createInstallPrompt(env)` returns `{ state, onChange, promptInstall, dismissIosHint, destroy }`. It captures and `preventDefault()`s `beforeinstallprompt`, uses the saved event **once**, clears it on `appinstalled`, hides everything in standalone mode, shows an iOS Add to Home Screen hint (Safari vs other iOS browsers, iPadOS desktop-UA detection), and remembers hint dismissal. `onChange` replays the current state to late subscribers.
- `install-prompt.check.ts`: assertions against a fake `EventTarget` window (Android flow, single use, late subscriber, iOS Safari/Chrome/iPadOS/real Mac, standalone).
- `tsconfig.check.json`: strict type-check config for the two files.

Verified with:
```
$ node_modules/.bin/tsc -p tsconfig.check.json; echo tsc exit=$?
tsc exit=0
$ node install-prompt.check.ts      # Node 22 strips the TS types
android: states none -> button -> none -> none
late subscriber: first state button
ios: hint shown, dismissal persisted, iPadOS detected
standalone: none
PASS: install-prompt
```
Result: **pass** (type-check clean and behaviour check passes). This was not run in a real browser; `beforeinstallprompt` only fires on real Chromium after the engagement heuristics (docs/01), and Playwright doesn't simulate it.
