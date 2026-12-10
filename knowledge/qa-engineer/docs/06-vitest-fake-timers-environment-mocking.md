# Vitest: fake timers, test environments, mocking
Source: https://vitest.dev/guide/mocking/timers
Source: https://vitest.dev/api/vi
Source: https://vitest.dev/guide/environment
Source: https://vitest.dev/guide/mocking
Retrieved: 2026-12-10

vitest.dev was blocked for direct fetch by the network proxy; pages were read through FireCrawl. Repo: `vitest` ^5.1 (installed 5.x), `jsdom` ^31, environment `jsdom` with `tests/setup.ts` (loads `fake-indexeddb/auto`).

## Fake timers
- `vi.useFakeTimers(config?)` wraps `setTimeout`, `setInterval`, `clearTimeout`, `clearInterval`, `setImmediate`, `clearImmediate` and **`Date`** until `vi.useRealTimers()`. Based on `@sinonjs/fake-timers`.
- **Not faked by default: `process.nextTick` and `queueMicrotask`** — opt in with `toFake: ['nextTick', 'queueMicrotask']`. `toFake` and `toNotFake` can't be combined. Faking `nextTick` hangs under `--pool=forks`.
- `now` option sets the start time (Date, number, Temporal).
- `vi.useRealTimers()` **discards** all scheduled fake timers.
- Advancing:
  - `vi.advanceTimersByTime(ms)` — runs every timer due within `ms` (or until queue empty).
  - `vi.advanceTimersByTimeAsync(ms)` — same, but also awaits **asynchronously scheduled** timers (timers created inside promise callbacks). Use this when the code under test chains `await` → `setTimeout`.
  - `vi.advanceTimersToNextTimer()` / `…Async()`, `vi.runAllTimers()` / `…Async()`, `vi.runOnlyPendingTimers()` / `…Async()`, `vi.advanceTimersToNextFrame()`.
  - `vi.getTimerCount()`, `vi.clearAllTimers()`, `vi.isFakeTimers()`.
- `vi.setSystemTime(date)` with fake timers simulates a clock change (affects `Date`, `performance.now`, `hrtime`) but **does not fire timers**. It does **not** reset between tests.
- `vi.setTimerTickMode(mode)` (4.1+): `'manual'` (default, only advance on demand), `'nextTimerAsync'`, `'interval'` (default when `fakeTimers.shouldAdvanceTime` is true).
- Automatic advancing: `vi.waitFor`/`vi.waitUntil` advance by `interval` before each check; `expect.poll` after each failed attempt.

## Test environments
- Built in: `node` (**default**), `jsdom`, `happy-dom` (faster, fewer APIs), `edge-runtime`.
- Per file: a control comment at the top, `// @vitest-environment jsdom`.
- With jsdom/happy-dom, CSS/asset imports follow Vite rules; failing external CSS imports → add the chain to `server.deps.inline`.
- "browser" is not an environment; use Browser Mode projects instead.
- Custom environments: package `vitest-environment-<name>` exporting `{ name, viteEnvironment, setup() }`.

## Mocking (cheat sheet highlights)
- Always clear/restore mocks between tests (`mockReset`, `vi.clearAllMocks()`).
- `vi.mock(path, factory)` is **hoisted** above imports. Partial mock with `importOriginal`. Internal calls inside the original module are not intercepted.
- `vi.spyOn(obj, 'method')`; getters with `vi.spyOn(exports, 'getter', 'get')` (not in Browser Mode).
- Globals: `vi.stubGlobal('fetch', fn)` — **not auto-reset** unless `unstubGlobals: true` or `vi.unstubAllGlobals()`.
- Env: `vi.stubEnv('VITE_X', 'v')` + `unstubEnvs: true`.
- Dates: `vi.setSystemTime()`; reset with `vi.useRealTimers()`.

## For Manna
- The repo's `TokenBucket` takes an injectable `Clock`, and `systemClock` calls global `setTimeout`/`Date.now` lazily — so it can be tested either with a hand-written FakeClock (as `tests/rate-limiter.test.ts` does) or with `vi.useFakeTimers()` (examples/03).
- When a limiter resolves promises and then schedules the next timer, use the **Async** advance variants or flush microtasks, otherwise assertions run before `.then` callbacks.
- `fetch` is a global in Node 22 and jsdom — mock with `vi.stubGlobal('fetch', vi.fn())` and enable `unstubGlobals`.
