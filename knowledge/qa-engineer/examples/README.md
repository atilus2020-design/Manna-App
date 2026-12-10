# qa-engineer examples — how they were run

All three were copied to `/tmp/claude-0/s/945604994895/scratchpad/qa-engineer/` with `node_modules` symlinked to the repo's (`ln -s /home/user/Manna-App/node_modules node_modules`), so they use the repo toolchain: Playwright **1.63.0** (preinstalled Chromium, no `playwright install`), `@axe-core/playwright` with axe-core **4.14.1**, Vitest **5.1.2**, Node 22. Nothing was added to `tests/` or `src/`. No network: every page and API is served by `route.fulfill`.

| Example | What it shows |
|---|---|
| `01-route-mock/route-mock.spec.ts` | `context.route('**/*')` in an **auto fixture** (`{ auto: true }`) that serves registered mocks and aborts + records anything else; teardown fails the test if an unmocked request happened. A tiny HTML page served from a fake origin `https://manna.test/` fetches a mocked OFF v3 product; assertions use `getByRole('heading', { level: 1, name })` and `getByRole('status')`. Covers 200, 404 → "Product not found", and the guard catching an unmocked call |
| `02-axe-light-dark/axe-light-dark.spec.ts` | axe scan with `page.emulateMedia({ colorScheme })` in light and dark on a page with two deliberate violations: `label-content-name-mismatch` (visible "Look up", `aria-label="Search"`) in both schemes, and `color-contrast` **only in dark**. Then the fixed page scans clean in both. Gate = serious/critical only |
| `03-vitest-rate-limiter/` | Self-contained `TokenBucket` (stand-in for `src/lib/rate-limiter.ts`) tested with `vi.useFakeTimers()`: burst, FIFO release per 6 s token, ≤ capacity + perMinute per 60 s, `vi.setSystemTime` jump, and why `advanceTimersByTimeAsync` is needed |
| `playwright.examples.config.ts` | Temp config: `testDir: '.'`, no webServer, `retries: 0`, `trace: 'off'`, `serviceWorkers: 'block'` |

## Verification (2026-12-10)

Playwright (examples 01 and 02):
```
$ npx playwright test -c playwright.examples.config.ts --trace off
Running 6 tests using 2 workers
  ✓  1 01-route-mock/route-mock.spec.ts:76:1 › renders a mocked OFF product and never touches the network (225ms)
  ✓  3 01-route-mock/route-mock.spec.ts:87:1 › maps a 404 from OFF to the not-found heading (70ms)
  ✓  4 01-route-mock/route-mock.spec.ts:96:1 › the guard catches a request nobody mocked (67ms)
  ✓  2 02-axe-light-dark/axe-light-dark.spec.ts:44:5 › broken page: label mismatch in both schemes, contrast only in dark (688ms)
  ✓  5 02-axe-light-dark/axe-light-dark.spec.ts:55:7 › fixed page has no serious/critical violations (light) (347ms)
  ✓  6 02-axe-light-dark/axe-light-dark.spec.ts:55:7 › fixed page has no serious/critical violations (dark) (321ms)
  6 passed (6.5s)
```
(The sandbox reported a memory kill of some process during this run; all 6 tests completed and passed. Use `--workers=1` on small machines.)

Negative check of the auto fixture: a copy of example 01 with the `net.expectBlocked(...)` line removed **failed** as intended:
```
Error: unmocked requests were attempted
+   "https://world.openfoodfacts.org/api/v3/product/3017624010701.json",
  > 46 |       expect(net.blocked, "unmocked requests were attempted").toEqual([]);
```
The broken-page assertions in example 02 are exact (`toEqual([...])`), so the run above is itself the proof that axe detected both violations (and only the contrast one was dark-specific).

Vitest (example 03):
```
$ cd 03-vitest-rate-limiter && npx vitest run --config vitest.examples.config.mts
 RUN  v5.1.2 /tmp/claude-0/s/945604994895/scratchpad/qa-engineer/03-vitest-rate-limiter
 Test Files  1 passed (1)
      Tests  5 passed (5)
```

Type-check of all example TypeScript (temp tsconfig: strict, `moduleResolution: Bundler`, `types: ["node"]`, `lib: ES2022 + DOM`):
```
$ npx tsc -p tsconfig.json
tsc exit=0
```

Extra probe (not kept as an example): axe `color-contrast` on a `backdrop-filter` glass bar over a gradient returned 0 violations, 0 passes, 3 incomplete — recorded in docs/05.
