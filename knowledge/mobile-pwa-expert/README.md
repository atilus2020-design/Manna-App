# mobile-pwa-expert knowledge

Reference notes from official docs, plus verified examples, for the agent that owns Manna's manifest, service worker / Workbox caching, install prompts, camera and barcode scanning. All files retrieved or verified **2026-12-10**.

| File | What it is for | Retrieved |
|---|---|---|
| [docs/01-manifest-and-install-criteria.md](docs/01-manifest-and-install-criteria.md) | Chrome's install criteria (192/512 icons, display values, 30 s + one tap), required manifest members, `icons` / `display` details | 2026-12-10 |
| [docs/02-install-prompt-and-ios.md](docs/02-install-prompt-and-ios.md) | `beforeinstallprompt` flow (preventDefault, single-use `prompt()`, `userChoice`), iOS Add to Home Screen and its limits, Android WebAPK vs shortcut | 2026-12-10 |
| [docs/03-service-worker-lifecycle.md](docs/03-service-worker-lifecycle.md) | Registration, scope, install/activate/waiting, updates, `clone()` + `waitUntil`, navigation preload | 2026-12-10 |
| [docs/04-workbox-caching-strategies.md](docs/04-workbox-caching-strategies.md) | The five Workbox strategies, opaque-response gotcha, how Manna maps each route | 2026-12-10 |
| [docs/05-camera-and-barcode-detection.md](docs/05-camera-and-barcode-detection.md) | `getUserMedia` errors and constraints, `BarcodeDetector` formats and the compat table (none on iOS) | 2026-12-10 |
| [examples/README.md](examples/README.md) | How each example was verified (commands and real output) | 2026-12-10 |
| [examples/manifest/](examples/manifest/) | Valid manifest, broken manifest, and a Node installability checker | 2026-12-10 |
| [examples/sw-offline/](examples/sw-offline/) | Cache-first static + network-first API service worker, with a Playwright check that offline reload works | 2026-12-10 |
| [examples/install-prompt/](examples/install-prompt/) | Typed `beforeinstallprompt` + iOS hint helper with a behaviour check | 2026-12-10 |

## Sources
- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable
- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest
- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/icons
- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/display
- https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers
- https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
- https://developer.mozilla.org/en-US/docs/Web/API/Barcode_Detection_API
- https://web.dev/articles/install-criteria
- https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest
- https://web.dev/learn/pwa/installation-prompt
- https://web.dev/learn/pwa/installation
- https://developer.chrome.com/docs/workbox/caching-strategies-overview
- https://developer.chrome.com/docs/workbox/modules/workbox-strategies

Fetch notes: direct fetches to developer.mozilla.org, web.dev and developer.chrome.com failed in this session (the hosts are not on the network allow-list), so every page above was read through the FireCrawl scrape tool. No page failed to load that way. The Chrome for Developers page used is the Lighthouse "installable manifest" audit; Chrome's own criteria list is published on web.dev ("What does it take to be installable?").

Precedence: Manna's own decisions live in `docs/03-pwa-installability.md` and `vite.config.ts`. These notes are background; where they disagree, the repo docs win and should be updated deliberately.
