# Playwright: writing tests, locators, auto-waiting
Source: https://playwright.dev/docs/writing-tests
Source: https://playwright.dev/docs/locators
Source: https://playwright.dev/docs/actionability
Retrieved: 2026-12-10

playwright.dev was blocked for direct fetch by the network proxy; pages were read through FireCrawl. Repo version: `@playwright/test` ^1.63 (`playwright-core` overridden to 1.63.0).

## Writing tests
- Tests **perform actions** and **assert state**. Playwright waits for actionability before each action and its assertions retry until met, so no manual waits.
- `page.goto()` waits for the load state.
- **Test isolation**: each test gets a fresh `BrowserContext` ("equivalent to a brand new browser profile"), even in one browser.
- Hooks: `test.describe`, `beforeEach`/`afterEach` (per test), `beforeAll`/`afterAll` (once **per worker**).
- Async web-first assertions (`await expect(locator).toBeVisible()`, `toHaveText`, `toHaveAttribute`, `toHaveCount`, `toBeFocused`, `toHaveURL`…) retry; generic matchers (`expect(x).toEqual(y)`) don't and aren't awaited.

## Locators
Recommended, in priority order of resilience: `getByRole` (explicit and implicit ARIA role + accessible name) → `getByText` → `getByLabel` → `getByPlaceholder` → `getByAltText` → `getByTitle` → `getByTestId`.
- `getByRole('button', { name: 'Sign in' })` — pass the accessible name to pinpoint. Name matching is substring and case-insensitive by default; `exact: true` for exact; RegExp allowed (`/submit/i`).
- Role locators follow W3C ARIA roles/attributes and accessible-name computation, but "**do not replace** accessibility audits".
- A locator re-resolves the DOM element **on every action** (it's a query, not a handle).
- Chain locators; `locator.filter({ hasText })` searches descendants case-insensitively.
- `getByText` always normalises whitespace, even with `exact`.
- **Strictness**: any action that targets one element throws if more than one matches ("strict mode violation"). `first()`/`last()`/`nth()` opt out but are "not recommended".

## Auto-waiting (actionability)
Before `click()` Playwright checks the locator resolves to exactly one element that is **Visible, Stable, Receives Events, Enabled, Not Inert**.

| Action | Visible | Stable | Receives events | Enabled | Editable | Not inert |
|---|---|---|---|---|---|---|
| click / check / tap / dblclick / setChecked / uncheck | yes | yes | yes | yes | – | yes |
| hover / dragTo | yes | yes | yes | – | – | – |
| fill / clear | yes | – | – | yes | yes | yes |
| selectOption | yes | – | – | yes | – | yes |
| focus / press / pressSequentially / dispatchEvent / setInputFiles / blur | – | – | – | – | – | – |

Definitions worth remembering:
- **Visible**: non-empty bounding box and not `visibility:hidden`. Zero-size and `display:none` are not visible; **`opacity:0` is visible**.
- **Stable**: same bounding box for at least two consecutive animation frames (so CSS transitions delay clicks; reduced-motion emulation speeds tests).
- **Enabled**: not `[disabled]` on button/select/input/textarea/option/optgroup, not inside a disabled `fieldset`, not a descendant of `[aria-disabled=true]`.
- **Receives events**: the element is the hit target at the action point (an overlay/sheet scrim over it blocks the click).
- **Not inert**: not in an `inert` subtree (modal `<dialog>` makes the rest inert).
- `force: true` skips non-essential checks — avoid; it hides real bugs.
- Failing checks within the timeout → `TimeoutError`.

## For Manna
- Prefer `getByRole(..., { name })` everywhere: it doubles as a cheap check that controls have the accessible names Wren specified (WCAG 2.5.3/4.1.2), e.g. `getByRole('dialog', { name: 'Welcome to Manna' })`.
- A sheet scrim intercepting clicks shows up as a "receives events" wait — a real UX bug, not a reason for `force`.
- `press()` and `focus()` skip actionability — when testing keyboard flows, assert `toBeFocused()` explicitly.
