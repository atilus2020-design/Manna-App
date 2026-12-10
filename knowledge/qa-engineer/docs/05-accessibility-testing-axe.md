# Accessibility testing with @axe-core/playwright, and axe rule label-content-name-mismatch
Source: https://playwright.dev/docs/accessibility-testing
Source: https://dequeuniversity.com/rules/axe/4.14/label-content-name-mismatch
Source: https://dequeuniversity.com/rules/axe/4.10/label-content-name-mismatch
Retrieved: 2026-12-10

Read through FireCrawl. Installed in the repo: `axe-core` **4.14** (via `@axe-core/playwright` ^4.14.1).

## Playwright accessibility guide
- `import AxeBuilder from '@axe-core/playwright'`; `const results = await new AxeBuilder({ page }).analyze(); expect(results.violations).toEqual([])`.
- **Disclaimer**: automated tests catch some problems; "many accessibility problems can only be discovered through manual testing".
- `analyze()` scans the page **in its current state** — open menus/sheets first and `waitFor()` the desired state.
- `.include(selector)` / `.exclude(selector)` (exclude drops **all** rules for that element and its descendants).
- `.withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa'])` limits to WCAG A/AA rules (matches Accessibility Insights FastPass). Add `wcag22aa` for 2.2 rules if wanted.
- `.disableRules(['duplicate-id'])` to suppress a known rule temporarily.
- Known issues: snapshot a **fingerprint** (`{ rule: v.id, targets: v.nodes.map(n => n.target) }`), never the whole violations array (contains HTML, brittle).
- Attach full results: `testInfo.attach('accessibility-scan-results', { body: JSON.stringify(results, null, 2), contentType: 'application/json' })`.
- Share config via a fixture `makeAxeBuilder` (`base.extend`).

## Rule `label-content-name-mismatch` (Deque)
- Title: "Elements must have their visible text as part of their accessible name". **User impact: Serious.**
- axe-core **4.14** page: Guidelines "WCAG 2.1 (A), WCAG 2.2 (A), EN 301 549, RGAA". The older **4.10** page listed it as "WCAG 2.1 **Experimental**". Locally, `axe.getRules()` in 4.14 reports tags `cat.semantics, wcag21a, wcag253, EN-301-549, EN-9.2.5.3, RGAAv4, RGAA-6.1.5` and `enabled: true` — so it **runs by default in 4.14**; on older axe versions it needed enabling (experimental tag).
- Applies to elements with: a widget role that supports **name from content** (button, checkbox, gridcell, link, menuitem, menuitemcheckbox, menuitemradio, option, radio, searchbox, switch, tab, treeitem), visible text content, **and** `aria-label` or `aria-labelledby`.
- Expectation: the complete visible text matches or is **contained** in the accessible name; leading/trailing whitespace and case are ignored.
- Pass: `<div role="link" aria-label="Next Page">next page</div>`; `<button aria-label="Next Page in the list">Next Page</button>`.
- Fail: `<div role="link" aria-label="OK">Next</div>`; `<button aria-label="the full">The full label</button>`.
- Fix: make `aria-label` contain the visible text in the same order; best practice: **start** with it.
- Maps to WCAG 2.5.3 Label in Name (see knowledge/ux-designer-apple-hig/docs/05).

## For Manna
- Gate (agent rule): **zero serious or critical** violations; filter on `v.impact` in the assertion so moderate/minor issues are reported but don't block, or assert `[]` if the team wants stricter.
- Scan each key state in **light and dark** (`tests/a11y/axe.spec.ts` already loops schemes). Dark mode is where colour-contrast regressions hide (examples/02 shows one).
- axe's `color-contrast` rule may not judge text on translucent glass. Observed locally (2026-12-10, axe 4.14.1, Chromium): a nav bar with `rgb(255 255 255/.8)` + `backdrop-filter: blur(20px)` over a gradient page gave **0 violations, 0 passes, 3 `incomplete`** nodes with "Element's background color could not be determined due to a background gradient". So a green axe run proves nothing about glass contrast: check `results.incomplete`, and keep Sable's worst-case script (knowledge/ui-designer-apple-liquid-glass/examples/glass-card) as the source of truth for glass.
