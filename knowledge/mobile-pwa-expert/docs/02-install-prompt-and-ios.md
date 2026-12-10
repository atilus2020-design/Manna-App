# Install prompt (beforeinstallprompt) and iOS installation
Source: https://web.dev/learn/pwa/installation-prompt
Source: https://web.dev/learn/pwa/installation
Source: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable
Retrieved: 2026-12-10 (via FireCrawl scrape; web.dev and developer.mozilla.org are not reachable directly from this session)

## The `beforeinstallprompt` flow (web.dev "Installation prompt", last updated 2022-03-09)
1. Listen for `beforeinstallprompt` on `window`. The browser fires it once it decides the app is installable.
2. Call `e.preventDefault()` to stop the default mini-infobar / install dialog on mobile, and **save the event**.
3. Show your own install UI. When the user clicks it, call `deferredPrompt.prompt()`. The user still goes through the browser's own install dialog.
4. `deferredPrompt.userChoice` is a promise resolving to `{ outcome }`, where `outcome` is `'accepted'` or `'dismissed'`.
5. **The saved event can be used only once**; set it to `null` after `prompt()`.

The event does **not** fire when:
- the PWA is already installed (web.dev: "valid only for desktop and WebAPK on Android");
- the app fails the install criteria (see 01);
- the app cannot be installed on this device for other reasons (e.g. kiosk mode, no permission).

MDN: the custom-button technique "is not supported on iOS".

Fallback (web.dev): if the event never fires, there is **no other way** to trigger the browser's install prompt. On platforms with manual install, such as iOS, show instructions instead, and only in browser mode; use `@media (display-mode: browser)` so installed (`standalone`/`fullscreen`) users never see them.

## iOS and iPadOS (web.dev "Installation", last updated 2024-09-20)
- "A browser prompt to install your PWA doesn't exist on iOS and iPadOS." These are called *home screen web apps* and are added manually from the browser **Share** menu:
  1. Open the Share menu (bottom or top of the browser).
  2. Tap **Add to Home Screen**.
  3. Confirm the name (the user can edit it).
  4. Tap **Add**.
- Add `<link rel="apple-touch-icon" href="...">`. Without it, the home-screen icon is a **screenshot of the page**.
- Only `standalone` display is supported: `minimal-ui` falls back to a browser shortcut, `fullscreen` falls back to `standalone`.
- Installed iOS web apps appear on the home screen, in Spotlight, Siri Suggestions and App Library search. They **lack badging and app shortcuts**.
- Bookmarks and PWAs look the same on the iOS home screen.

MDN, browser support for installing from the web:
- iOS 16.3 and earlier: install only with **Safari**.
- iOS 16.4 and later: from the Share menu in **Safari, Chrome, Edge, Firefox and Orion**.
- Desktop Safari (macOS Sonoma / Safari 17+): File > Add to Dock, for any site with or without a manifest. (web.dev's 2024 page still says Safari for macOS "does not support installability"; MDN is newer, Oct 2026.)
- Firefox desktop does not install manifest PWAs.

## Android (web.dev, MDN)
- **WebAPK** (a real app entry in the launcher, Settings > Apps and the app switcher): only from Chrome on devices with Google Mobile Services, and Samsung Internet on Samsung devices. A WebAPK can update its icon and metadata and can't be installed twice.
- Everything else (Firefox, Edge, Opera, Brave, Samsung Internet on other phones, or Chrome when minting fails or the criteria aren't met) creates a **browser-badged shortcut**: not in the launcher, no install-only capabilities, metadata can't update, and it can be added several times.
- The wording of the install menu item varies ("Install" vs "Add to Home screen").
- Installability checks can take several seconds, so do not expect the event the moment the page loads.

## How Manna uses this
- `src/lib/pwa.ts` captures `beforeinstallprompt` at start-up, exposes `canPromptInstall()` / `promptInstall()`, and nulls the event after one use. iOS users get an Add to Home Screen hint whose dismissal is remembered in `localStorage` (`manna.iosInstallHint.dismissed`).
- `examples/install-prompt/` is a dependency-injected version of the same logic with a runnable check.
- `index.html` already has `apple-touch-icon` (180 px) and the `apple-mobile-web-app-*` meta tags.
