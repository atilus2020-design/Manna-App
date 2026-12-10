# Playwright emulation, webServer config, retries
Source: https://playwright.dev/docs/emulation
Source: https://playwright.dev/docs/test-webserver
Source: https://playwright.dev/docs/test-retries
Retrieved: 2026-12-10

Read through FireCrawl (playwright.dev blocked for direct fetch).

## Emulation
- **Devices**: `...devices['iPhone 13']` / `devices['Desktop Chrome']` in a project's `use`. Device presets set userAgent, screen, viewport, `isMobile`, `hasTouch`. "Desktop Chrome" uses a Windows UA; set `userAgent: undefined` to keep the host's.
- Override `viewport` / `isMobile` **after** spreading the device (order matters). `page.setViewportSize()` per page; `deviceScaleFactor` for high-DPI.
- `isMobile`: whether meta viewport is honoured and touch events enabled.
- `locale`, `timezoneId` (browser only; runner TZ via the `TZ` env var).
- `permissions` (`['notifications']`, `['geolocation']`), `context.grantPermissions(perms, { origin })`, `clearPermissions()`; `geolocation`.
- **Colour scheme and media**: `colorScheme: 'light' | 'dark' | 'no-preference'` in config/`test.use`, or `page.emulateMedia({ colorScheme: 'dark' })`; `media: 'print'`.
- **`reducedMotion`** (`'reduce'|'no-preference'`), **`forcedColors`** (`'active'|'none'`), **`contrast`** (`'more'|'no-preference'`) emulate `prefers-reduced-motion`, `forced-colors`, `prefers-contrast`. There is **no** option for `prefers-reduced-transparency` in this list.
- `offline: true` (or `context.setOffline`) affects navigations, fetch, XHR, WebSockets — not WebRTC.
- `javaScriptEnabled: false`.

## webServer
| Property | Notes |
|---|---|
| `command` | Shell command to start the server |
| `url` | Ready when it returns 2xx, 3xx, 400, 401, 402 or 403 (`port` is deprecated) |
| `reuseExistingServer` | Commonly `!process.env.CI`; if false, throws when something already listens |
| `timeout` | Startup wait, default **60000** ms |
| `stdout` / `stderr` | default `"ignore"` / `"pipe"` |
| `env` | Inherits `process.env` plus `PLAYWRIGHT_TEST=1` |
| `cwd` | Defaults to the config file's directory |
| `gracefulShutdown` | Default SIGKILL of the process group; `{ signal: 'SIGTERM', timeout: 500 }` |
| `wait` | Regexes on stdout/stderr; named groups go into env |
| `name` | Log prefix, default `[WebServer]` |
- Array form launches several servers. Set `use.baseURL` so `goto('./login')` and `route()` resolve relative URLs (via `new URL()`).

## Retries and flaky tests
- Default: **no retries**. `--retries=3` or `retries: 3` in config; `test.describe.configure({ retries: 2 })` per group.
- After any failure the **whole worker process is discarded** and a new one starts (beforeAll runs again).
- Outcomes: **passed**, **flaky** (failed then passed on retry), **failed** (failed all retries).
- `testInfo.retry` tells you which attempt you're on (e.g. clean state before retry).
- Serial mode (`test.describe.configure({ mode: 'serial' })`): later tests skipped after a failure; the group retries together. Prefer isolated tests.

## For Manna
- Repo config: `retries: process.env.CI ? 1 : 0`, `trace: 'off'`, `webServer` builds and runs `vite preview` on 4173 with a 180 s timeout, projects `mobile-390`, `reflow-320`, `camera` (fake media stream flags).
- A test that only passes on retry is reported **flaky** — per the agent rules that's a bug to fix, not a pass to accept; never raise retries to get green.
- Light/dark: loop `test.use({ colorScheme })` per describe block (as `tests/a11y/axe.spec.ts` does) or call `page.emulateMedia` mid-test (examples/02).
- Glass fallback can be tested under `contrast: 'more'`; reduced transparency cannot be emulated with these options.
