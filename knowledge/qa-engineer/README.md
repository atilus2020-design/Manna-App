# Knowledge: qa-engineer

Reference notes from official Playwright, Vitest and Deque (axe-core) documentation, plus runnable examples verified with the repo's toolchain. All retrieved **2026-12-10**.

## docs/
| File | What it is for | Sources | Retrieved |
|---|---|---|---|
| [01-playwright-writing-tests-locators-actionability.md](docs/01-playwright-writing-tests-locators-actionability.md) | Test structure and isolation, locator priority (`getByRole` first), strictness, full actionability table and definitions | playwright.dev writing-tests, locators, actionability | 2026-12-10 |
| [02-playwright-fixtures.md](docs/02-playwright-fixtures.md) | Built-in fixtures, custom/worker/auto fixtures, ordering, timeouts, options | playwright.dev test-fixtures | 2026-12-10 |
| [03-playwright-network-mocking.md](docs/03-playwright-network-mocking.md) | `route`/`fulfill`/`continue`/`abort`, HAR, WebSockets, glob rules, redirects, service-worker gotcha | playwright.dev mock, network | 2026-12-10 |
| [04-playwright-emulation-config-webserver-retries.md](docs/04-playwright-emulation-config-webserver-retries.md) | Devices, viewport, colorScheme/reducedMotion/forcedColors/contrast, offline; webServer options; retries and flaky classification | playwright.dev emulation, test-webserver, test-retries | 2026-12-10 |
| [05-accessibility-testing-axe.md](docs/05-accessibility-testing-axe.md) | AxeBuilder usage, tags, exclude/disableRules, fingerprints, fixture; rule `label-content-name-mismatch` (scope, pass/fail, 4.10 experimental vs 4.14 WCAG A); axe vs glass | playwright.dev accessibility-testing; dequeuniversity.com rules 4.14 and 4.10 | 2026-12-10 |
| [06-vitest-fake-timers-environment-mocking.md](docs/06-vitest-fake-timers-environment-mocking.md) | `vi.useFakeTimers` scope and defaults, sync vs Async advancing, `setSystemTime`, tick modes; environments; mocking cheat sheet | vitest.dev timers guide, vi API, environment, mocking | 2026-12-10 |

## examples/
See [examples/README.md](examples/README.md) for commands and real output.
| Path | What it shows | Verified |
|---|---|---|
| `examples/01-route-mock/` | Auto fixture network guard + `route.fulfill` JSON mock + `getByRole` on a page served from a fake origin | PASS (3/3); negative check fails as intended |
| `examples/02-axe-light-dark/` | axe in light and dark: violations detected (one dark-only), then fixed | PASS (3/3) |
| `examples/03-vitest-rate-limiter/` | Vitest fake timers on a token bucket | PASS (5/5) |
| `examples/playwright.examples.config.ts` | Temp config used for 01 and 02 | used in the runs above; `tsc` clean |

## Fetch notes
- playwright.dev and vitest.dev were blocked by the network proxy for direct fetch; read through FireCrawl. dequeuniversity.com read through FireCrawl.
- No page failed to load.
