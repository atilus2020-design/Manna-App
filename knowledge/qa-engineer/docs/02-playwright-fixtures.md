# Playwright fixtures (including automatic fixtures)
Source: https://playwright.dev/docs/test-fixtures
Retrieved: 2026-12-10

Read through FireCrawl (playwright.dev blocked for direct fetch).

## Built-in fixtures
| Fixture | Type | Meaning |
|---|---|---|
| `page` | Page | Isolated page for this test |
| `context` | BrowserContext | Isolated context for this test; `page` belongs to it |
| `browser` | Browser | Shared across tests in a worker |
| `browserName` | string | `chromium`, `firefox` or `webkit` |
| `request` | APIRequestContext | Isolated API client for this test |

## Creating fixtures
- `const test = base.extend<{ myFixture: T }>({ myFixture: async ({ page }, use) => { /* setup */ await use(value); /* teardown */ } })`.
- Fixtures are **on-demand / lazy**: only set up when a test or hook asks for them. "Non-automatic fixtures are executed lazily."
- Dependency order: if A depends on B, B is set up before A and torn down after A.
- Override built-ins the same way (e.g. a `page` that is pre-seeded).

## Scopes
- **Test-scoped** (default): set up/torn down around each test.
- **Worker-scoped**: tuple syntax `[fn, { scope: 'worker' }]`; set up once per worker process, torn down when the worker exits; get their **own timeout** equal to the test timeout.

## Automatic fixtures
- "Automatic fixtures are set up for each test/worker, even when the test does not list them directly." Tuple syntax with `{ auto: true }`, e.g. `[async ({ page }, use, testInfo) => {...}, { auto: true }]`.
- Ordering: auto worker fixtures before anything else in the worker; **auto test fixtures before `beforeEach`** and the test.
- Official example: collect debug logs and attach them only when `testInfo.status !== testInfo.expectedStatus`.

## Timeouts and options
- Fixture setup/teardown time counts toward the test timeout; give slow fixtures their own `{ timeout: 60000 }`.
- **Option fixtures**: `[defaultValue, { option: true }]`, overridable from config `use: {}` or `test.use()`. Array/object option values must be wrapped (`[actualPersons, { scope: 'test' }]`).

## For Manna
- Put the "no live hosts ever" network guard in an **auto** fixture so a test author can't forget it: route `**/*`, fulfil fixtures for OFF and `/api/*`, abort and record everything else, then fail in teardown if anything foreign was attempted. The repo's `tests/e2e/fixtures.ts` already routes everything and records `blocked`; see examples/01 for a minimal auto-fixture version.
- Keep axe config in a fixture (`makeAxeBuilder`) — the Playwright accessibility guide recommends exactly that (docs/04).
