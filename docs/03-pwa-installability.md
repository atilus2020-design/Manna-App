# 03 — Making Manna an installable PWA (iPhone and Android), and when to go native

## 1. Android / Chrome install criteria

Chrome fires `beforeinstallprompt` and offers an install button when all of the following are true ([web.dev: install criteria](https://web.dev/articles/install-criteria)):

- The app is served over **HTTPS** (Netlify does this by default).
- A **web app manifest** includes:
  - `name` or `short_name`;
  - `icons` with at least a **192 px** and a **512 px** icon;
  - `start_url`;
  - `display` set to `standalone`, `fullscreen`, `minimal-ui` or `window-controls-overlay`;
  - `prefer_related_applications` absent or `false`.
- The user has engaged with the page: at least one tap or click, and at least 30 seconds of viewing.
- The app is not already installed.

Chrome no longer requires a service worker for installability, but **Manna ships one anyway** for offline support and caching.

UX: capture `beforeinstallprompt`, hide the default prompt, and show our own "Install Manna" button after the first successful scan, which is the moment the app has proven useful.

## 2. iPhone / iPad (Safari, WebKit)

- **No install prompt and no `beforeinstallprompt`.** The user installs via **Share → Add to Home Screen**. Show a one-time, dismissible hint with an illustration when the app is not running standalone, in iOS Safari and in Chrome, Edge or Firefox on iOS 16.4+ (`isIosInstallCapable` in `src/lib/pwa.ts`); never in in-app browsers. Detect standalone with `matchMedia('(display-mode: standalone)')` or `navigator.standalone`.
- **Since iOS 26, every site added to the Home Screen opens as a web app by default** ([WebKit: Safari 26.0 features](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)). Other browsers on iOS can also add to the Home Screen.
- Web Push works only for Home Screen web apps (iOS 16.4+), and only after a permission request triggered by a user tap ([WebKit: Web Push for web apps on iOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)). Manna doesn't need push in v1.
- Add `<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png">` (iOS still prefers it over manifest icons). Also set `<meta name="theme-color">` and a `viewport` with `viewport-fit=cover`, and handle `env(safe-area-inset-*)`.
- Storage: a Home Screen web app has its own storage and gets the same quota as Safari, and it is less likely than Safari to have that storage evicted. Still, treat IndexedDB as a cache, never as the only copy of anything important. Call `navigator.storage.persist()` where supported.

## 3. The camera and barcode scanning (the critical cross-platform gap)

| Platform | Native `BarcodeDetector` |
|---|---|
| Chrome / Samsung Internet / WebView on Android | ✅ Supported |
| Safari on iOS / any iOS browser (all WebKit) | ❌ Not supported (behind a flag since Safari 17) |
| Desktop Chrome | Partial (depends on the OS) |
| Firefox | ❌ |

Sources: [MDN BarcodeDetector compatibility](https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector), [caniuse](https://caniuse.com/mdn-api_barcodedetector).

**Design.** Feature-detect `'BarcodeDetector' in window` and check that `getSupportedFormats()` includes `ean_13`. Otherwise lazy-load a **WebAssembly ZXing-based polyfill**, such as `barcode-detector` (npm; a ponyfill built on `zxing-wasm`), so the rest of the code uses one API.
- Camera: `getUserMedia({ video: { facingMode: 'environment' } })`. This needs HTTPS and a user gesture on iOS. Use `<video playsinline muted>` (required on iOS).
- Formats: EAN-13, EAN-8, UPC-A, UPC-E.
- Scan at about 10–15 fps from a cropped region of interest to save battery. Stop the stream when the tab is hidden.
- **Always offer manual barcode entry** (a numeric keypad input) for denied permissions, damaged codes, or desktop users.

## 4. Manifest (starting point)

```json
{
  "name": "Manna — Food Scanner",
  "short_name": "Manna",
  "id": "/",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#F3F5F2",
  "theme_color": "#24613F",
  "description": "Scan food barcodes for ingredients, nutrition, allergens and additive risk.",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "shortcuts": [{ "name": "Scan", "url": "/scan" }, { "name": "Compare", "url": "/compare" }],
  "screenshots": [
    { "src": "/screens/scan.png", "sizes": "1080x1920", "type": "image/png", "form_factor": "narrow" }
  ]
}
```

Netlify headers: serve `manifest.webmanifest` as `application/manifest+json`, and serve `sw.js` with `Cache-Control: no-cache` so updates ship immediately.

## 5. Service worker strategy

| Resource | Strategy |
|---|---|
| App shell (HTML, JS, CSS, icons, the bundled `chemical-risk.json`) | Precache at install, versioned by the build hash |
| OFF product API `GET /api/v3/product/*` | StaleWhileRevalidate, cache name `off-products`, max 300 entries, max age 7 days |
| OFF product images | CacheFirst, max 200 entries, 30 days, opaque responses allowed |
| OFF search | NetworkFirst with a 4 s timeout, cache fallback |
| `/api/*` (our Netlify Functions) and the **Agent Console** | **NetworkOnly, never cached** |

Use **Workbox** (`workbox-build` or `vite-plugin-pwa`) rather than writing this by hand. Show an "Update available, tap to reload" toast when a new worker is waiting.

## 6. PWA or native wrapper (Capacitor)?

Stay a **PWA** for v1. Everything Manna needs (camera, offline, install, storage) works on both platforms with the polyfill above.

Consider **Capacitor** (wrapping the same web code in a native shell) only if one of these becomes a requirement:

| Need | Why a PWA falls short |
|---|---|
| App Store / Play Store presence and discoverability | PWAs can't be listed on the iOS App Store. On Android, a Trusted Web Activity (Bubblewrap) can put the PWA in Play without Capacitor. |
| Fast, robust native barcode scanning (ML Kit / AVFoundation) in poor light | The WASM decoder on iOS is good but slower |
| Push notifications for every iOS user without installing | iOS web push requires Home Screen install |
| Background tasks, HealthKit / Health Connect, NFC, Bluetooth scales | Not available to web apps on iOS |
| Guaranteed persistent storage | iOS may evict web storage |

Capacitor reuses the same `dist/` build. Keeping the Netlify deploy as the web version costs little, so we lose nothing by starting with a PWA.
