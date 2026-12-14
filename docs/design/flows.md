# Manna — user flows and information architecture

> Owner: **Wren** (`ux-designer-apple-hig`). Visuals: [visual-language.md](visual-language.md). Words: [content.md](content.md).
> Scope: the food PWA, plus sign-in, register and password reset (§9, ADR 0005). The Agent Console screens themselves are out of scope; §9 covers only how a `super_admin` reaches them.
> Source docs: [02 use case and scoring](../02-use-case-and-scoring.md), [03 PWA](../03-pwa-installability.md), [06 testing and accessibility](../06-testing-and-accessibility.md). Types: `src/types.ts`.

Design question for every screen: *a stressed parent in a busy aisle, one thumb, two seconds. What do they need to know right now?*

---

## 1. Principles

1. **Verdict first.** On a result, the allergy verdict is the first thing seen, read and announced. Everything else is progressive disclosure below it.
2. **Never claim certainty.** No "safe". Every result carries "Always check the package label" and the Open Food Facts attribution.
3. **No dead ends.** Every error state offers a next action, and manual barcode entry is always on the Scan screen.
4. **One hand.** Primary actions sit in the bottom half of the screen. Touch targets are at least 44 × 44 CSS px for primary actions and never below 24 × 24.
5. **No account needed to scan.** Allergies and history stay on the device. Sign-in (§9) is asked for only when a feature needs our server: the recipe, and the Agent Console for `super_admin`. Product lookups go to Open Food Facts.

---

## 2. Information architecture

```
App shell
├── Tab bar (floating, bottom; glass)       role=navigation, aria-label="Main"
│   ├── Scan       (default tab, route /scan, also "/")
│   ├── History    (route /history)
│   ├── Compare    (route /compare; badge with count 0–4)
│   └── Settings   (route /settings)
├── Result         (route /product/:code; pushed over the current tab, back returns)
│   └── Sheets: "How is this calculated?", Additive detail, Nutrition detail
├── Recipe         (route /product/:code/recipe; pushed from Result)
├── First-run setup (sheet over Scan, first launch only)
├── Account        (routes /auth/sign-in, /auth/register, /auth/forgot, /auth/reset, /auth/callback; pushed, see §9)
├── Agents         (route /console; only rendered for role super_admin, entry in Settings → Account)
└── Global banners: Offline, Update available, Install hint (iOS) / Install button
```

- Tab bar order: **Scan, History, Compare, Settings**. Each tab is an icon **and** a visible text label. The current tab has `aria-current="page"`.
- Tabs keep their own state (scroll position, Compare tray). Tapping the active tab scrolls to top / returns to the tab root.
- Result is a pushed view with a back button labelled with the previous view's name ("Scan", "History", "Compare"). Hardware/browser Back works (History API).
- Sheets are `<dialog>` elements, modal, dismissible by a Close button, Esc and swipe-down (swipe is an addition, never the only way).

### Navigation behaviour (all views)

- On every view change: update `document.title` ("Result: Oat biscuits · Manna"), then move focus to the new view's `<h1>` (`tabindex="-1"`).
- Opening a sheet moves focus to the sheet's heading; closing returns focus to the control that opened it.
- Respect reduced motion: view pushes become a cross-fade (or instant).

---

## 3. Shared components (names the engineer will build)

| Component | Used on | Notes / classes |
|---|---|---|
| `TabBar` | shell | `.tabbar`, glass, 4 items, icons from `src/components/icons.tsx` |
| `ViewHeader` | all views | `<h1>`, optional back button and trailing action |
| `ManualEntry` | Scan, Not found, No camera | `<form>` with `<label>`, `<input inputmode="numeric" pattern="[0-9]*" autocomplete="off" maxlength="14">`, submit button. Validates 8, 12, 13 or 14 digits |
| `VerdictBanner` | Result, History rows (compact), Compare header | `.verdict-{contains,may-contain,unknown,none-listed}`; icon + title + detail line |
| `ScoreCard` | Result | Manna score 0–100 with its parts, or "Not enough data" |
| `NutritionCard` | Result | Nutri-Score letter with text label, NOVA group, nutrient levels (low/moderate/high with words) |
| `AdditiveList` | Result | Product-level summary badge + rows `.badge-risk-*`, each opens Additive sheet |
| `AlternativesList` | Result | Up to 5 product cards; or `HealthierVersionCard` |
| `ProductCard` | History, Alternatives, Compare picker | image (decorative `alt=""` unless no name), name, brand, compact verdict |
| `Disclaimer` | Result, Recipe, Additive sheet | "Always check the package label. Not medical advice." + ODbL attribution link |
| `StateMessage` | all states | icon, heading, one line of body, one primary action, optional secondary |
| `Skeleton` | loading | `.skeleton` blocks matching final layout |
| `Banner` | shell | offline / update / install; `role="status"` |
| `Sheet` | Result | `.sheet` on `<dialog>` |
| `Chip` | Settings, setup | `.chip` toggle buttons with `aria-pressed` |

---

## 3a. Welcome screen (every launch)

When the app opens on the Scan screen (`/` or `/scan`), a full-screen welcome comes first: gold sun mark, "Manna" wordmark, "Know what's in your food.", three short points, and Exodus 16:4. The user taps **Continue** (focused on arrival) or anywhere on the screen to go on. Only then does the Scan screen mount, so the allergy set-up sheet (§4) and any camera prompt come after it. Shown once per launch (sessionStorage), not on in-app navigation or reload, and never for deep links (a product, History, Compare, Settings). No tab bar while it shows.

## 4. First run: allergy profile set-up (≤ 3 taps, skippable)

Shown once, as a sheet over the Scan screen, on the first launch (flag in `localStorage`), after the welcome screen (§3a). The camera does **not** start until the sheet is closed.

```
┌──────────────────────────────┐
│  Welcome to Manna      (h1)  │
│  Tell us what to look out    │
│  for. Stays on this phone.   │
│                              │
│  [Gluten] [Milk] [Eggs]      │  ← 14 chips, most common first,
│  [Peanuts] [Nuts] [Soy] ...  │    wrap, multi-select, aria-pressed
│  [Sesame] [Fish] ...         │
│                              │
│  [  Save and start scanning ]│  ← .btn-primary (full width)
│  [ Skip for now ]            │  ← .btn-secondary / text button
│  You can change this any     │
│  time in Settings.           │
└──────────────────────────────┘
```

- Tap count: one allergen (tap 1) → "Save and start scanning" (tap 2). Skipping is 1 tap. Two allergens: 3 taps.
- Chip order (most common first): Peanuts, Nuts (tree nuts), Milk, Eggs, Gluten, Soy, Sesame, Fish, Crustaceans, Molluscs, Mustard, Celery, Sulphites, Lupin. Labels map to `AllergenId` (`soybeans` → "Soy", `nuts` → "Tree nuts", `sulphites` → "Sulphites").
- Diet toggles (vegan/vegetarian) are **not** in first run; they live in Settings, to keep this to ≤ 3 taps.
- "Save" with nothing selected behaves like Skip (profile saved as empty; verdict kind becomes `no_profile`).
- Accessibility: sheet is a modal `<dialog>` with `aria-labelledby` on the h1; chips are a `role="group"` with `aria-label="Allergens"`; each chip is a `<button aria-pressed>`; chip state shown by a check icon **and** fill, not colour alone. Esc = Skip.

---

## 5. Screens

Each screen lists: purpose, content order (top to bottom), components, states, and accessibility acceptance criteria (AC). ACs are written to be testable by `qa-engineer`.

### 5.1 Scan (tab, default)

**Purpose:** get a barcode into the app in the fewest seconds, by camera or by typing.

**Content order**
1. `h1` "Scan" (may be visually hidden on the camera layout, but present and focus target).
2. Camera viewport (≈ 60 % of viewport height on phones, max 480 px) with a rounded region-of-interest frame and a glass caption chip: "Point the camera at a barcode". The `<video>` is `playsinline muted`, `aria-hidden="true"`; the viewport container has `role="img"` and `aria-label="Camera view. Point the camera at a barcode."`.
3. Torch toggle (only if supported), glass round button, `aria-pressed`.
4. **Manual entry form, always visible below the camera** ("Or type the barcode" + numeric field + "Look up" button). Never hidden behind an error or a disclosure.
5. Recent scans strip: last 3 products as compact cards (tap → Result). Hidden if History is empty.
6. Live region (visually hidden): `aria-live="polite"` announces "Barcode found: 3017620422003. Looking it up…".

**Flow:** camera detects EAN-13/EAN-8/UPC-A/UPC-E → haptic tick (if available) → navigate to Result in loading state. The camera stops when Scan is not visible (tab change, `visibilitychange`).

**States**

| State | Trigger | What the user sees | Primary action | Secondary |
|---|---|---|---|---|
| Idle / camera live | permission granted | viewport + frame + caption | (scanning) | Manual entry |
| Camera starting | `getUserMedia` pending | viewport with skeleton shimmer + "Starting camera…" | — | Manual entry |
| Camera not yet allowed (iOS needs gesture) | permission `prompt` | viewport replaced by `StateMessage` (camera icon): "Use your camera to scan" | "Turn on camera" (triggers `getUserMedia`) | Manual entry |
| **Permission denied** | `NotAllowedError` | `StateMessage` (camera-off icon): "Camera is off for Manna" + how to re-enable (platform text) | "Type a barcode instead" (focuses the input) | "Try again" |
| **No camera** | `NotFoundError` / no `mediaDevices` / desktop | `StateMessage` (keypad icon): "No camera found" | focus moves to manual input | — |
| Scanner loading (polyfill) | WASM loading | caption "Getting the scanner ready…" | — | Manual entry |
| Invalid manual entry | wrong length / non-digit / bad check digit | inline error under the field, `aria-invalid="true"`, `aria-describedby` → error text | fix and resubmit | — |
| Offline | `navigator.onLine === false` | Offline banner at top (see §6); scanning still works; cached products open | — | — |

**AC (Scan)**
- [ ] Focus moves to `h1` "Scan" on entering the tab (after the first-run sheet closes).
- [ ] The manual entry `<input>` and its "Look up" button are present and visible in **every** state of this screen, at 320 px width and at 200 % zoom, without horizontal scrolling.
- [ ] Manual input has a visible `<label>`, `inputmode="numeric"`, and errors are linked with `aria-describedby` and announced.
- [ ] The camera viewport has a text alternative; the video itself is hidden from AT.
- [ ] "Barcode found" is announced via the polite live region before navigation.
- [ ] No scanning action needs a gesture other than a single tap (WCAG 2.5.7).
- [ ] Camera stream stops within 1 s when the tab is hidden.

### 5.2 Result (pushed: `/product/:code`)

**Purpose:** answer "can I/my child eat this?" first, then "is it good?", then "what instead?".

**Layout spec (top to bottom, single column, max-width 640 px, centred)**

```
┌─ glass toolbar ───────────────────────────┐
│ ‹ Scan                    [+ Compare] [⋯] │  sticky, .glass
└───────────────────────────────────────────┘
  [img 64px]  Product name            (h1)
              Brand · Quantity
┌─ VerdictBanner (aria-live region) ────────┐
│ ⛔  Contains peanuts                       │  1. ALLERGY VERDICT
│     Contains: peanuts, milk. Check label. │
└───────────────────────────────────────────┘
  Always check the package label.             2. Disclaimer line (small)
┌─ ScoreCard ───────────────────────────────┐
│ Manna score  62 / 100                     │  3. SCORE + parts
│ Nutrition 60 · Processing 20 · Additives… │
│ How is this calculated? ›                 │
└───────────────────────────────────────────┘
┌─ NutritionCard ───────────────────────────┐  4. NUTRITION (collapsed detail)
│ Nutri-Score C · NOVA 4 Ultra-processed    │
│ Fat  moderate | Sugars high | Salt low …  │
│ Per 100 g details ›                       │
└───────────────────────────────────────────┘
┌─ AdditiveList ────────────────────────────┐  5. ADDITIVES / CHEMICAL RISK
│ Highest additive risk: [▲ High]  3 found  │
│ E250 (sodium nitrite)        [▲ High]   › │
│ E330 (citric acid)           [● Low]    › │
└───────────────────────────────────────────┘
┌─ Alternatives ────────────────────────────┐  6. ALTERNATIVES or HEALTHIER VERSION
│ Better choices in this category           │
│ [card] [card] [card]                       │
└───────────────────────────────────────────┘
  Ingredients (disclosure <details>)          7. Ingredients text, allergens & traces
  Data from Open Food Facts (ODbL) ·          8. Footer: attribution, data date,
  Not medical advice · Report a problem          "Not medical advice"
```

- **Contains override:** when the verdict is `contains`, the score card is still shown but **below** the verdict, and the alternatives section heading becomes "Alternatives without your allergens".
- `no_profile` verdict: banner shows "Set up your allergies to see a verdict" with a "Set up" button (opens the first-run sheet), then the product's listed allergens as plain text.
- Score: show the number and its parts, never only the number. `score === null` → "Not enough data to score this product".
- Nutrition: Nutri-Score letter always with words ("Nutri-Score E, lowest"). NOVA 4 shows "Ultra-processed" as context, not as risk. Nutrient levels use words (Low / Moderate / High) plus a level icon shape.
- Additives: summary = highest level + count per level. Each row: E-number expanded ("E250 (sodium nitrite)"), risk badge (icon + word), chevron. Opens the **Additive sheet**: level, plain reason, `context` line if any (e.g. IARC note, labelled "Context"), citation for Extremely high (regulator, document, date), source link, "data as of {generatedAt}", disclaimer.
- No additives → "No additives listed" (with "Additive data comes from the ingredient list on Open Food Facts").
- Alternatives: up to 5 `ProductCard`s, each with its compact verdict for *your* profile. If none qualify → `HealthierVersionCard` ("No better match found. Make a healthier version at home." + button). Loads lazily after the verdict is shown.
- Toolbar actions: "Add to compare" (toggles; disabled with explanation when 4 are already chosen), overflow: "Open on Open Food Facts", "Share".

**States**

| State | What the user sees | Actions |
|---|---|---|
| **Loading** (≤ ~2 s typical) | toolbar + skeleton: name line, verdict-shaped block, 2 card blocks. Live region: "Looking up product…". `aria-busy="true"` on main | Cancel (back) |
| Loading slow (> 4 s) | skeleton + line "Still looking… Open Food Facts is a little slow right now." | Cancel |
| Found | layout above | as above |
| Found from cache while offline | layout + small chip "Saved copy · {date}" | — |
| **Not found** (`not_found`) | `StateMessage` (help icon): "We couldn't find this product" + barcode shown + `ManualEntry` prefilled for correction | "Scan again" (primary), "Add it to Open Food Facts" (external link, secondary) |
| **Unknown data** (verdict `unknown`) | grey verdict banner "Not enough data. Read the label." Score may still show; ingredients missing note | — |
| Partial data | each missing part says what is missing in place ("No nutrition data yet") rather than hiding the card | — |
| **Offline, not cached** (`error/network` + offline) | `StateMessage` (wifi-off): "You're offline" + "This product isn't saved on this phone yet." | "Try again" (primary), "Open History" |
| Network error (online) | `StateMessage` (wifi-off): "We couldn't reach Open Food Facts" | "Try again" |
| **Rate-limited** (`rate_limited`, or client token bucket queued) | `StateMessage` (clock/info): "Waiting politely…" + "Open Food Facts asks apps not to send too many requests at once. We'll look this up in a few seconds." + countdown (polite live region, updated every 5 s, not every second). Auto-retries | "Cancel" |
| Server error | "Open Food Facts is having trouble" | "Try again" |
| Invalid barcode | "That barcode doesn't look right" + `ManualEntry` | "Scan again" |

**AC (Result)**
- [ ] Focus moves to the `h1` (product name; "Looking up product" while loading) on arrival.
- [ ] The verdict container is an `aria-live="polite"` region; its text is announced once when the verdict appears.
- [ ] When the verdict is **Contains**, the banner has `role="alert"` (assertive) and a haptic buzz (`navigator.vibrate([200])`) fires only as an addition.
- [ ] The verdict is the first content after the product heading in DOM order and in reading order.
- [ ] Every verdict, risk level and nutrient level shows an icon **and** a text label; nothing relies on colour alone.
- [ ] The text "Always check the package label" and "Data from Open Food Facts (ODbL)" link are visible on every found/unknown result, as real text.
- [ ] Never shows the word "safe" (automated text check on rendered DOM).
- [ ] Sheets: focus to sheet heading on open, trapped, Esc closes, focus returns to the opener.
- [ ] At 320 px and 200 % zoom: no horizontal scroll except inside the nutrition table wrapper; toolbar actions remain reachable.
- [ ] Rate-limited countdown is announced at most every 5 s.

### 5.3 Recipe: "Make a healthier version" (pushed)

**Purpose:** when no alternative qualifies, offer a homemade version that avoids the user's allergens.

**Content order:** `h1` "A healthier homemade {product type}" → allergen note ("Made without: peanuts, milk") → "What we changed and why" (swaps list) → Ingredients (list) → Steps (ordered list) → Disclaimer ("Check every ingredient label for your allergens. Not medical advice.") → "Suggested by AI. Review before cooking."

**States**

| State | UI |
|---|---|
| Loading | skeleton list + "Writing a recipe… this can take up to 20 seconds." `aria-busy` |
| Offline / function error | Fall back to offline swap cards: `h2` "Simple swaps you can try" + rule-based cards, with a note "You're offline, so here are some simple swaps instead." |
| Rate-limited (429 from `/api/recipe`) | "Waiting politely…" pattern; offer swap cards meanwhile |
| Success from cache | same as success (no indicator needed) |

**AC:** focus to h1; numbered steps use `<ol>`; AI-generated label is visible text; allergen note is above the ingredients.

### 5.4 History (tab)

**Purpose:** re-open recent products fast, including offline; add to Compare.

**Content order:** `h1` "History" → search field ("Search history", filters by name/brand/barcode, client-side) → verdict filter (button group "Filter by verdict": "All" default, "Contains or may contain", "None listed"; toggle buttons with `aria-pressed`; combined with search; hidden when the profile has no allergens; "unknown" and "no profile" rows show only under "All"; not persisted) → list of `ProductCard`s grouped by day ("Today", "Yesterday", date) with compact verdict (icon + short label) and "Saved for offline" indicator → "Clear history" (bottom, destructive, confirm dialog). No Open Food Facts attribution footer here (owner decision, Dec 2026): History only re-lists saved scans; the ODbL credit stays on Result, Compare and Settings.

Each row: tap → Result. Secondary control per row: "Add to compare" toggle button (`aria-pressed`, labelled with product name). Swipe-to-delete is optional and must have a button equivalent ("Remove" in a row's overflow).

**States**

| State | UI |
|---|---|
| Empty | `StateMessage` (history icon): "No scans yet" / "Products you scan appear here, and stay on this phone." / primary "Scan a product" → Scan tab |
| Search no match | "No products match "{query}"" + "Clear search" |
| Filter no match | "No products match this filter" (or the search heading when a query is set) + "Show all" (resets filter and search) |
| Loading (IndexedDB) | 3 skeleton rows (usually < 100 ms; show skeleton only after 150 ms) |
| Offline | Offline banner; list works; rows not cached show "Needs connection" |
| Clear confirm | `<dialog>` "Clear all history?" / "This removes saved products from this phone. Your allergy settings stay." / "Clear history" (destructive) / "Cancel" (default focus) |

**AC:** focus to h1; list is a `<ul>`; each row is one link with the product name as accessible name plus verdict text; compact verdict has text, not only an icon; Clear requires confirmation; compact verdict re-computed against the **current** profile.

### 5.5 Compare (tab)

**Purpose:** compare up to 4 products side by side, per 100 g / 100 ml.

**Content order:** `h1` "Compare" → selection tray (up to 4 chips with product name + remove "x" button, labelled "Remove {name} from compare") → "Add product" button (opens picker sheet: tabs "From history" | "Scan or type barcode") → comparison table → note "Values per 100 g (per 100 ml for drinks). Data from Open Food Facts (ODbL)."

**Table spec:** real `<table>` inside a horizontally scrollable wrapper (`.table-scroll`, `tabindex="0"`, `role="region"`, `aria-label="Comparison table, scrolls sideways"`). `<caption>` "Nutrition per 100 g for {n} products". Column headers = product names (`<th scope="col">`), first column sticky = row headers (`<th scope="row">`).

Rows in order: Your allergens (verdict, icon + text) · Manna score · Nutri-Score · NOVA group · Highest additive risk · Energy (kcal) · Fat · Saturated fat · Sugars · Salt · Fibre · Protein.

"Better" value per row: cell gets `.is-better` styling **and** a text suffix "lower" / "higher" (visually as a small tag, e.g. "Lowest"), and the row header has a hidden note "(better value marked)". Mixed units (g vs ml) → show a warning row "Mixed units: some values are per 100 ml".

**States**

| State | UI |
|---|---|
| Empty (0) | `StateMessage` (compare icon): "Compare up to 4 products" / "Add products from your history or scan new ones." / primary "Add product", secondary "Scan a product" |
| One product | table with one column + prompt card "Add one more to compare" |
| Full (4) | "Add product" disabled with visible reason "Compare holds 4 products. Remove one to add another." |
| Loading a column | skeleton column; others render |
| A product failed / offline not cached | column header shows the barcode with "Couldn't load" and "Try again" |
| Rate-limited while batch loading | "Waiting politely…" line above the table; loaded columns stay |

**AC:** focus to h1; table has caption, `th scope`; scroll wrapper is keyboard-focusable with visible focus; "better" is conveyed in text; remove buttons have unique names; at 320 px the table scrolls inside its wrapper and the page itself does not.

### 5.6 Settings (tab)

**Content order:** `h1` "Settings" →
1. **Your allergies** (`h2`): 14 chips (same component as first run) + "Selected: 2" status text. Changes save immediately; polite status "Saved".
2. **Diet** (`h2`): toggle switches "Vegan", "Vegetarian" (`role="switch"` or checkbox).
3. **About the data** (`h2`): "Data from Open Food Facts (ODbL)" link; "Additive risk data as of {date}"; "How the Manna score works" (opens sheet).
4. **Install Manna** (`h2`, only when not installed): Android → "Install" button (`beforeinstallprompt`); iOS → instructions "Tap Share, then Add to Home Screen".
5. **Account** (`h2`, §9.6): signed out → "Sign in" / "Create account"; signed in → email, "Log out", "Log out on all devices"; `super_admin` only → "Agents" row.
6. **Your data** (`h2`): "Your allergies and history stay on this phone." · "Clear history" · "Reset everything" (confirm).
7. Footer: version, "Not medical advice".

**States:** none-selected ("No allergies selected. You'll see the allergens each product lists, without a personal verdict."); reset confirm dialog; storage unavailable (private mode): "Settings can't be saved in this browser mode."

**AC:** focus to h1; chip group labelled; each chip `aria-pressed`; save feedback via polite live region; destructive actions confirmed in a `<dialog>` with Cancel focused by default.

---

## 6. Global states and banners

| Banner | When | Copy (see content.md) | Behaviour |
|---|---|---|---|
| Offline | `offline` event | "You're offline. Saved products still work." | Top, below toolbar, `role="status"`, non-blocking; disappears on `online` with "Back online" for 3 s |
| Update available | SW waiting | "A new version is ready." [Reload] | Bottom, above tab bar; does not steal focus |
| Install (Android) | after first successful scan, once | "Add Manna to your home screen for faster scanning." [Install] [Not now] | Dismiss remembered |
| Install hint (iOS Safari, not standalone) | after first successful scan, once | "Add Manna to your Home Screen: tap Share, then Add to Home Screen." [Got it] | Dismiss remembered |

Banners never cover the verdict and never take focus automatically.

---

## 7. Verdict logic → UI mapping

| `AllergyVerdict.kind` | Class | Icon | Title | Live | Haptic |
|---|---|---|---|---|---|
| `contains` | `.verdict-contains` (solid) | `IconAlertOctagon` | "Contains {allergens}" | `role="alert"` | buzz 200 ms |
| `may_contain` | `.verdict-may-contain` | `IconAlertTriangle` | "May contain {allergens}" | polite | short tick |
| `unknown` | `.verdict-unknown` | `IconHelpCircle` | "Not enough data" | polite | none |
| `none_listed` | `.verdict-none-listed` | `IconCheckCircle` | "None of your allergens are listed" | polite | none |
| `no_profile` | `.verdict-unknown` | `IconInfo` | "Set up your allergies to see a verdict" | polite | none |

| `RiskLevel` | Class | Icon shape | Label |
|---|---|---|---|
| `extreme` | `.badge-risk-extreme` (solid) | octagon | Extremely high |
| `high` | `.badge-risk-high` | triangle | High |
| `moderate` | `.badge-risk-moderate` | diamond/square | Moderate |
| `low` | `.badge-risk-low` | circle | Low |
| `unknown` | `.badge-risk-unknown` (dashed outline) | question circle | Not assessed |

---

## 8. Cross-cutting accessibility acceptance criteria

- [ ] `<html lang="en">`; one `<h1>` per view; heading levels don't skip.
- [ ] Focus is moved to the view `<h1>` on every route change; sheets/dialogs trap focus and restore it.
- [ ] Visible focus ring (≥ 3:1 against adjacent colours, 2 px min) on every interactive element.
- [ ] Layout reflows at **320 CSS px** width and at **200 % zoom** with no loss of content or two-dimensional scrolling (only the Compare table wrapper scrolls sideways).
- [ ] Text uses `rem`; the app respects OS text size; no text in images.
- [ ] Touch targets ≥ 44 × 44 CSS px for primary actions; ≥ 24 × 24 for all others with spacing.
- [ ] `prefers-reduced-motion`: no parallax, no shimmer animation (static skeleton), view transitions instant or fade.
- [ ] `prefers-reduced-transparency` and `prefers-contrast: more`: glass becomes opaque, borders strengthen.
- [ ] axe-core: zero serious/critical violations in every state listed above (each state must be reachable in e2e via fixtures).
- [ ] Manual entry on Scan is never hidden or collapsed. At 200 % zoom it may sit below the fold, so the camera viewport shrinks to at most 50 % of the viewport height there (`max-height: 50dvh`), and every camera error state has a "Type a barcode instead" button that moves focus to the input.

---

## 9. Account: register, sign in, forgot password, sign out (ADR 0005)

Owner: Wren. Auth calls: `supabase-auth-engineer`. Visuals: Sable (reuse existing form, button and sheet components; no new tokens unless needed). Build: `frontend-engineer` in `src/features/auth/**`. Copy: [content.md](content.md) §11.

**Principles for these screens**
- Sign-in is never a wall in front of scanning. It appears only when a feature needs it (§9.5), and Back always returns to where the person was.
- One primary action per screen, in the bottom half. Google sits **above** email ("Continue with Google" is one tap; email needs typing), separated by an "or" divider.
- Messages never reveal whether an email has an account (security T8).
- Password managers and autofill must work: real `<form>`, `<label>`s, `autocomplete` (`email`, `current-password`, `new-password`), `type="email"`, no paste blocking, a show/hide password toggle (a button with `aria-pressed`).

### 9.1 Register (`/auth/register`)
**Content order:** `h1` "Create your account" → one line on why ("An account lets you make healthier recipes. Your allergies stay on this phone.") → **Continue with Google** → "or" → Email → Password (hint: "At least 10 characters") → [Create account] → "Already have an account? Sign in" link.

| State | UI |
|---|---|
| Submitting | button shows progress, `aria-busy`, fields read-only |
| Sent | replace form with `h2` "Check your email" + "We sent a link to {email}. Open it on this phone to finish." + [Resend] (after 60 s) + "Wrong email? Start again". Focus to the h2 |
| Invalid email / password too short | inline error under the field, linked with `aria-describedby`, `aria-invalid="true"`; focus to the first invalid field; an error summary at the top for more than one |
| Weak / leaked password (server) | "Choose a different password. This one is too common or has appeared in a data breach." |
| Network / server error | "We couldn't reach the sign-in service. Check your connection and try again." [Try again] |

An existing email gets the same "Check your email" screen (no "already registered" message).

### 9.2 Sign in (`/auth/sign-in`)
**Content order:** `h1` "Sign in" → **Continue with Google** → "or" → Email → Password → "Forgot password?" link (right-aligned, ≥ 24 px target) → [Sign in] → "New to Manna? Create an account".

| State | UI |
|---|---|
| Wrong email or password | one message for both: "That email and password don't match. Try again or reset your password." Focus to the message (`role="alert"`) |
| Email not confirmed | "Confirm your email first. We can send the link again." [Send link] |
| Too many attempts (429) | "Too many tries. Wait a minute, then try again." |
| Success | return to the page that asked for sign-in (`next`, same-origin relative paths only), else Settings. Polite status "Signed in" |

### 9.3 Continue with Google
- A full-width secondary button with Google's "G" logo and the label **"Continue with Google"**, following Google's branding guidelines (Sable checks the logo and colours).
- Tap → browser goes to Google → returns to `/auth/callback`. The callback shows a centred spinner and "Signing you in…" (`role="status"`) and then routes like a successful sign-in.
- **Cancelled or error on return** (`?error=` / `error_description`): show the sign-in screen with "Google sign-in didn't finish. Try again or use your email." Never show the raw error text.
- In the installed iOS Home Screen app, the OAuth round trip may leave standalone mode (re-check on a device; Juno owns the test). If it opens Safari, the callback page says "You're signed in. Return to Manna." Email sign-in is always offered as the fallback.

### 9.4 Forgot and reset password
1. `/auth/forgot`: `h1` "Reset your password" → Email → [Send reset link] → always the same result: `h2` "Check your email" + "If an account exists for {email}, we sent a link. It works once and expires soon." Focus to the h2.
2. `/auth/reset` (opened from the email; PKCE code exchanged, then removed from the URL): `h1` "Choose a new password" → New password (`autocomplete="new-password"`, hint) → [Save password] → success: polite "Password changed. You're signed in." and route to Settings.
3. Link expired or already used: "This link has expired. Request a new one." [Send a new link] → `/auth/forgot` with the email prefilled if known.

### 9.5 Where sign-in is asked for
- **Recipe** ("Make a healthier version"): if signed out, the Recipe view shows its intro and, in place of the result, "Sign in to make a recipe" with [Sign in] and [Create account], plus the offline swap cards below so it is never a dead end. After sign-in, return to the recipe.
- **Agents** (`/console`): signed out → the sign-in screen, then back. Signed in without `super_admin` → a plain page: `h1` "Not available", "This area is for Manna administrators." [Back to Scan]. No hint about how to get access. The Agents row never appears in Settings for non-admins.
- A function answering 401 mid-session (expired) → refresh silently once; if that fails, a sheet "Your session ended. Sign in again to continue." and the current screen state is kept.

### 9.6 Settings → Account and sign-out
- Signed out: one line "Sign in to make healthier recipes." + [Sign in] + [Create account].
- Signed in: "Signed in as {email}" (with a Google icon if the identity is Google) → [Log out] (this device, no confirm, polite status "Signed out") → [Log out on all devices] (confirm dialog, Cancel focused by default).
- `super_admin`: an extra row **Agents** → `/console`.
- "Delete my account": shown as "Email us to delete your account" until a deletion flow exists (open question Q6).

### 9.7 Acceptance criteria (in addition to §8)
- [ ] Every auth screen: one `h1`, focus to it on entry; `document.title` "Sign in · Manna" etc.
- [ ] Inputs have visible labels (not placeholders only), `autocomplete` as above, `inputmode="email"`; errors linked via `aria-describedby`, announced, and never shown by colour alone.
- [ ] Show/hide password toggle is a `<button>` with `aria-pressed` and the label "Show password".
- [ ] "Continue with Google" and every primary button ≥ 44 × 44 CSS px; links ≥ 24 × 24 with spacing.
- [ ] Identical text for unknown email vs wrong password, and for reset of an unknown email.
- [ ] Reflows at 320 px and 200 % zoom; the on-screen keyboard never hides the primary button (it scrolls into view).
- [ ] axe: zero serious/critical in light and dark for every state in 9.1–9.6.
- [ ] Non-admins never see the Agents row, and `/console` shows "Not available" (the server enforces it regardless).

