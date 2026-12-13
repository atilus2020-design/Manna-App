# Manna — visual language

> Owner: **Sable** (`ui-designer-apple-liquid-glass`). Flows and words come from Wren: [flows.md](flows.md), [content.md](content.md).
> Implementation: `src/styles/tokens.css` (tokens), `src/styles/base.css` (reset + utilities), `src/components/icons.tsx` (icons).
> This is an **original** look inspired by layered, translucent interface design. It uses no Apple assets, SF Symbols artwork, fonts or trademarks; it relies on the platform's own system font.

## 1. Principles

1. **Content first, chrome floats.** Product information sits on solid, calm surfaces. Navigation (tab bar, toolbars, sheets, scan caption) floats above it on a translucent material.
2. **Glass is for chrome only.** Never put body text on thin glass. Chrome glass is at least 86 % opaque (light) / 84 % (dark), so text stays legible over *any* content beneath it (worst cases computed in §4).
3. **Concentric shapes.** Inner radius = outer radius − padding. A 22 px card holding 8 px padding holds 14 px buttons; the 30 px sheet holds 22 px cards. Tab bar and toolbar are full pills, and their selected items are pills too.
4. **Meaning has three channels.** Every verdict and risk has a **colour + icon shape + text label** (and, for the strongest states, a fill/border treatment). Remove the colour and it still reads.
5. **Restraint.** One accent (celestial blue), warm ivory neutrals, gold only as a highlight; colour is reserved for meaning.
6. **"Morning sky" theme (2026-12).** Manna is the bread from heaven (Exodus 16:4), so the look is light and calm rather than "garden": an ivory canvas with a soft sky glow at the top, deep celestial-blue actions, gold highlights (score meter, welcome-screen sun), and a system serif (`--font-display`: New York on Apple, Georgia elsewhere) for titles and the wordmark. Dark mode is a night sky. Verdict and risk colours (§3.2, §3.3) are semantic and deliberately unchanged.

## 2. Materials

| Material | Token(s) | Where | Fallback |
|---|---|---|---|
| Canvas | `--color-bg` | page background | — |
| Surface | `--color-surface` | cards, lists, table | — |
| Surface 2 | `--color-surface-2` | inset groups, chips, stripes | — |
| Chrome glass | `--glass-bg` + `--glass-blur` (`blur(20px) saturate(170%)`) + `--glass-highlight` + `--glass-edge` | `.glass`: tab bar, toolbar, round floating buttons | No `backdrop-filter` support → same 86 % fill, no blur (still legible: contrast is computed without blur). `prefers-reduced-transparency`, `prefers-contrast: more`, `forced-colors` → fully opaque `--glass-bg-solid` |
| Thick glass | `--glass-bg-thick` (92 %) | `.sheet` (has body text) | as above |
| Overlay chip | `--overlay-chip-bg` (black 60 %) | scan caption over live camera | reduced transparency → solid black |
| Scrim | `--color-scrim` | `::backdrop` of sheets/dialogs | — |

Performance (mid-range Android): only the tab bar, one sticky toolbar and an open sheet use `backdrop-filter` at any time; never apply `.glass` to list rows or cards; blur radius is capped at 20 px; no animated blur.

The glass edge is drawn with an inner 1 px highlight (`inset 0 1px 0`) plus a 1 px outer hairline and a soft float shadow. This gives the "lens" edge without images.

## 3. Colour system

### 3.1 Neutrals and accent

| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-bg` | `#FBF8F1` (ivory) | `#0E1424` (night) | canvas |
| `--sky-glow` | white → `#EEF4FC` → `#F6F1E4` | `#2A3A63` → `#172241` | decorative gradient at the top of the canvas |
| `--color-surface` | `#FFFFFF` | `#182033` | cards |
| `--color-surface-2` | `#F1EDE3` | `#222B40` | chips, insets |
| `--color-text` | `#1E2A44` | `#EDF0F7` | body |
| `--color-text-secondary` | `#55607A` | `#AAB3C8` | secondary text |
| `--color-border` | `#E6DFCF` | `#2C3650` | decorative hairlines only |
| `--color-border-strong` | `#7D7A70` | `#76819A` | input / control boundaries (≥ 3:1) |
| `--color-accent` | `#2F4E86` (celestial blue) | `#9FBCF0` | primary buttons, links, selected chip |
| `--color-on-accent` | `#FFFFFF` | `#0E1424` | text on accent |
| `--color-accent-tint` / `--color-on-accent-tint` | `#E6EEFB` / `#2A4778` | `#1F2F52` / `#C7D8F8` | active tab pill |
| `--color-gold` | `#A88426` | `#E3C56B` | decorative highlights and icons only (≥ 3:1 on bg) |
| `--color-gold-text` | `#7A5A12` | `#E3C56B` | gold used for text (≥ 4.5:1) |
| `--color-focus` | `#0B57D0` | `#8AB4F8` | focus ring (blue, distinct from every verdict colour) |
| `--color-danger` / `--color-on-danger` | `#A1201A` / `#FFFFFF` | `#FFB4AB` / `#3A0905` | destructive buttons |

The PWA `theme_color` and `background_color` are the canvas `#FBF8F1`, so the status bar and splash blend with the app; the dark `theme-color` meta is `#0E1424` (§11).

### 3.2 Verdicts (allergy)

| Verdict | Class | Treatment | Icon | Light fg / bg | Dark fg / bg |
|---|---|---|---|---|---|
| Contains | `.verdict-contains` | **Solid fill**, white text | Octagon "!" `IconAlertOctagon` | `#FFFFFF` on `#A1201A` | `#3A0905` on `#FFB4AB` |
| May contain | `.verdict-may-contain` | Tint + **2 px solid border** | Triangle "!" `IconAlertTriangle` | `#7A4600` on `#FFF1D9` | `#FFCC80` on `#33240A` |
| Not enough data | `.verdict-unknown` | Tint + **2 px dashed border** | Circle "?" `IconHelpCircle` | `#4A5058` on `#ECEEF1` | `#C3C9D1` on `#2A2F35` |
| None of your allergens listed | `.verdict-none-listed` | Tint, no border | Circle check `IconCheckCircle` | `#1C6136` on `#E2F3E7` | `#8EDBA8` on `#12301D` |

Colour-blindness: under deuteranopia/protanopia the red and green converge, so the system does not rely on hue. Contains is the only **solid, high-luminance-difference** block; May contain is the only **solid-bordered** one; Unknown the only **dashed** one; each has a distinct icon silhouette (octagon / triangle / question / check) and a text title. Tint tokens `--verdict-contains-bg/fg` exist for small inline uses (e.g. the "Contains" chip in an allergen list) and pass at 6.57:1.

### 3.3 Additive risk

| Level | Class | Treatment | Icon | Label | Light | Dark |
|---|---|---|---|---|---|---|
| Extremely high | `.badge-risk-extreme` | **Solid** | octagon | "Extremely high" | `#FFFFFF` on `#7D1538` | `#3B0418` on `#FFB0C8` |
| High | `.badge-risk-high` | Tint + **2 px** border | triangle | "High" | `#A33A0B` on `#FDEBE1` | `#FFB68F` on `#3A1A0A` |
| Moderate | `.badge-risk-moderate` | Tint + 1 px border | diamond `IconAlertDiamond` | "Moderate" | `#7A4600` on `#FFF1D9` | `#FFCC80` on `#33240A` |
| Low | `.badge-risk-low` | Tint, no border | circle check | "Low" | `#1C6136` on `#E2F3E7` | `#8EDBA8` on `#12301D` |
| Not assessed | `.badge-risk-unknown` | Tint + **dashed** border | circle "?" | "Not assessed" | `#4A5058` on `#ECEEF1` | `#C3C9D1` on `#2A2F35` |

Extremely high uses a wine/plum hue (not the allergy red) so an additive badge is never confused with the "Contains" verdict. `VerdictIcon` and `RiskIcon` maps in `icons.tsx` give the icon for each kind/level.

## 4. Contrast (computed, WCAG 2.x relative luminance)

Computed with a script over the exact hex values (glass rows: the translucent fill alpha-blended over the worst-case content beneath, ignoring blur, which only helps). Text needs ≥ 4.5:1, UI/icons/focus ≥ 3:1.

### Light

| Pair | Ratio |
|---|---|
| text `#1E2A44` / bg `#FBF8F1` | 13.47 |
| text / surface `#FFFFFF` | 14.29 |
| text-secondary `#55607A` / surface | 6.29 |
| text-secondary / bg | 5.93 |
| text-secondary / surface-2 `#F1EDE3` | 5.38 |
| accent `#2F4E86` (links) / surface | 8.22 |
| accent / bg | 7.75 |
| on-accent `#FFFFFF` / accent (primary button, selected chip) | 8.22 |
| chip text / chip bg | 12.22 |
| active tab text `#2A4778` / pill `#E6EEFB` | 7.92 |
| gold `#A88426` / bg (UI, decorative) | 3.30 |
| gold text `#7A5A12` / bg | 6.00 |
| border-strong `#7D7A70` / surface (UI) | 4.29 |
| focus `#0B57D0` / surface (UI) | 6.39 |
| focus / bg (UI) | 5.82 |
| Contains: `#FFFFFF` / `#A1201A` | 7.67 |
| Contains tint: `#A1201A` / `#FDE9E7` | 6.57 |
| May contain: `#7A4600` / `#FFF1D9` | 6.97 |
| Unknown: `#4A5058` / `#ECEEF1` | 7.00 |
| None listed: `#1C6136` / `#E2F3E7` | 6.47 |
| Risk extreme: `#FFFFFF` / `#7D1538` | 10.31 |
| Risk high: `#A33A0B` / `#FDEBE1` | 5.73 |
| Risk moderate: `#7A4600` / `#FFF1D9` | 6.97 |
| Risk low: `#1C6136` / `#E2F3E7` | 6.47 |
| Risk unknown: `#4A5058` / `#ECEEF1` | 7.00 |
| field error `#A1201A` / bg · / surface | 7.00 · 7.67 |
| danger button `#FFFFFF` / `#A1201A` | 7.67 |
| glass text `#1E2A44` / glass 86 % over **black** | 10.35 |
| glass text / glass over white | 14.29 |
| tab inactive `#3F4A63` / glass over black · over red `#A1201A` | 6.42 · 6.95 |
| tab active `#2F4E86` / glass over black · over red | 5.95 · 6.45 |
| scan caption `#FFFFFF` / black 60 % over **white** | 5.74 |
| scan frame `#FFFFFF` / dimmed camera (~`#595959`) (UI) | 7.00 |
| High contrast: text-secondary `#2B3550` / surface | 12.15 |
| High contrast: border `#3F4A63` / surface | 8.86 |

Dark: text `#EDF0F7` / surface `#182033` 14.23, / bg 16.09; text-secondary `#AAB3C8` / surface 7.73, / surface-2 6.72; accent `#9FBCF0` / surface 8.45; on-accent / accent 9.55; on-accent-tint / tint 9.21; gold / bg 10.89; border-strong / surface 4.16; glass text / glass 84 % over white 8.59; glass secondary over white 5.48; high-contrast secondary `#D3D9E6` 11.47.

### Dark

| Pair | Ratio |
|---|---|
| text `#EAF0EC` / bg `#0D1310` | 16.26 |
| text / surface `#18201B` | 14.41 |
| text-secondary `#A7B3AC` / surface | 7.68 |
| text-secondary / surface-2 `#232C27` | 6.63 |
| accent `#7DD3A0` / surface | 9.27 |
| on-accent `#0D1310` / accent | 10.47 |
| chip text / chip bg | 12.44 |
| active tab `#A6E6BF` / pill `#1E3A2A` | 8.67 |
| border-strong `#6E7C74` / surface (UI) | 3.80 |
| focus `#8AB4F8` / surface · / bg (UI) | 7.90 · 8.91 |
| Contains: `#3A0905` / `#FFB4AB` | 10.13 |
| Contains tint: `#FFB4AB` / `#3A1411` | 9.60 |
| May contain: `#FFCC80` / `#33240A` | 10.16 |
| May-contain border / bg (UI) | 12.70 |
| Unknown: `#C3C9D1` / `#2A2F35` | 8.09 |
| None listed: `#8EDBA8` / `#12301D` | 8.76 |
| Risk extreme: `#3B0418` / `#FFB0C8` | 10.11 |
| Risk extreme fg / surface | 9.75 |
| Risk high: `#FFB68F` / `#3A1A0A` | 9.26 |
| Risk moderate / low / unknown | 10.16 / 8.76 / 8.09 |
| field error `#FFB4AB` / bg | 11.07 |
| danger button `#3A0905` / `#FFB4AB` | 10.13 |
| glass text / glass 84 % over **white** | 8.67 |
| tab inactive `#B9C4BD` / glass over white | 5.58 |
| tab active `#7DD3A0` / glass over white · over black | 5.58 · 9.76 |
| High contrast: text-secondary `#CED8D2` / surface | 11.40 |

Not meaning-bearing (exempt): `--color-border` hairlines, skeleton blocks, the decorative tab pill fill against glass (the pill's *text* carries the state, plus `aria-current`).

## 5. Typography

System stack: `-apple-system, system-ui, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif`. All sizes in `rem`, so they follow the OS / browser text size.

| Token | rem / px @16 | Weight | Use |
|---|---|---|---|
| `--text-2xl` | 2.25 / 36 | 700, tabular | Manna score number |
| `--text-xl` | 1.75 / 28 | 700, −0.01em | `h1` view title |
| `--text-lg` | 1.5 / 24 | 700 | verdict title |
| `--text-md` | 1.25 / 20 | 600 | `h2`, card titles |
| `--text-base` | 1.0625 / 17 | 400 | body, buttons (600) |
| `--text-sm` | 0.875 / 14 | 400–600 | secondary, badges, chips, table |
| `--text-xs` | 0.75 / 12 | 600 | tab labels, legal — minimum size |

Line height 1.45 body, 1.2 headings. Numbers in score/table use `font-variant-numeric: tabular-nums` (`.numeric`). Inputs are ≥ 16 px to stop iOS zoom on focus.

## 6. Spacing, radii, layout

- 4 px grid: `--space-1` 4 · `-2` 8 · `-3` 12 · `-4` 16 (gutter) · `-5` 24 · `-6` 32 · `-7` 48 · `-8` 64.
- Radii: `--radius-xs` 6 · `-sm` 10 · `-md` 14 (buttons, inputs) · `-lg` 22 (cards, verdict) · `-xl` 30 (sheets, scanner) · `-pill`.
- Reading column `--content-max` 40rem; single column on phones; at ≥ 48rem the same column stays centred (no multi-column result layout in v1).
- Floating tab bar: 64 px tall, inset 12 px from the screen edges and the home indicator (`env(safe-area-inset-bottom)`), max 28rem wide. `body` reserves bottom padding so content never hides behind it.
- Safe areas: `--safe-*` tokens; `viewport-fit=cover` required in `index.html`.
- Touch: `--touch-min` 44 px on `.btn`, `.chip`, `.input`, `.list-row`, tab items, `summary`.

## 7. Elevation

`--shadow-sm` (cards), `--shadow-md` (banners), `--shadow-float` (glass chrome, sheets, dialogs). Dark mode shadows are deeper and rely more on the glass edge highlight than on shadow.

## 8. Motion

| Token | Value | Use |
|---|---|---|
| `--dur-instant` | 80 ms | press feedback |
| `--dur-fast` | 150 ms | colour/opacity, chip toggle, button press scale 0.97 |
| `--dur-base` | 240 ms | tab pill move, view cross-fade |
| `--dur-slow` | 360 ms | sheet rise, verdict entrance (`.verdict-enter`: 6 px rise + 0.98 → 1 scale, slight settle) |
| `--dur-shimmer` | 1400 ms | skeleton shimmer |
| `--ease-standard` | `cubic-bezier(0.2,0,0,1)` | most |
| `--ease-emphasized` | `cubic-bezier(0.3,0,0,1.15)` | press release, verdict (tiny overshoot) |

Reduced motion (`prefers-reduced-motion: reduce`): every duration token becomes `0ms`, a global rule clamps CSS animations/transitions, the skeleton is static (shimmer only under `no-preference`), smooth scrolling is off, view pushes become instant. Haptics are unaffected (they're not motion).

## 9. Utility classes (base.css)

| Class | Purpose / states |
|---|---|
| `.app-main` | centred reading column with safe-area top padding |
| `.stack`, `.stack-sm`, `.stack-lg` | vertical flex with gap (`--stack-gap` override) |
| `.row`, `.row-between`, `.row-nowrap`, `.grow` | horizontal wrap flex |
| `.visually-hidden`, `.skip-link` | screen-reader-only text; skip link shows on focus |
| `.glass` | chrome material; `.glass .text-secondary` uses glass-safe colour |
| `.card`, `.card-inset`, `a.card` / `button.card` | surfaces; tappable cards scale to 0.985 on press |
| `.btn` + `.btn-primary`, `.btn-secondary`, `.btn-plain`, `.btn-danger`, `.btn-glass`, `.btn-block` | states: hover, `:active` (scale 0.97), `:focus-visible` ring, `:disabled` / `[aria-disabled=true]` (45 % opacity + not-allowed), `[aria-busy=true]` (spinner, label hidden but still in accessibility tree) |
| `.field`, `.input`, `.field-hint`, `.field-error` | form fields; `.input[aria-invalid=true]` gets a 2 px red border (plus error text with icon) |
| `.chip`, `.chip-group` | toggle chips; selected via `[aria-pressed=true]` or `.is-selected` (fill + put `IconCheck` inside) |
| `.verdict` + `.verdict-contains`, `.verdict-may-contain`, `.verdict-unknown`, `.verdict-none-listed`; `.verdict-title`, `.verdict-detail`, `.verdict-icon`; `.verdict-compact`; `.verdict-enter` | verdict banner (grid: icon spans title+detail); compact pill variant for History/Compare |
| `.badge` + `.badge-risk-extreme`, `-high`, `-moderate`, `-low`, `-unknown` | risk badges (put the `RiskIcon` inside) |
| `.tabbar`, `.tabbar-count` | floating glass tab bar (`<nav class="tabbar glass">` > `ul` > `li` > `a[aria-current]`) |
| `.toolbar` | sticky glass pill header for pushed views |
| `.sheet`, `.sheet-grabber`, `.sheet-header` | bottom sheet on `<dialog>` (`showModal()`) |
| `.dialog` | centred confirm dialog on `<dialog>` |
| `.banner` | offline / update / install banners |
| `.state` | empty / error state message (icon, heading, text, actions) |
| `.scanner`, `.scanner-frame`, `.scanner-caption` | camera viewport, region-of-interest frame, glass caption |
| `.table-scroll`, `.table`, `.is-better`, `.better-tag`, `.numeric` | compare table: scroll wrapper (give it `tabindex="0" role="region" aria-label`), sticky row headers, better-value cell (tint + bold + text tag) |
| `.list-grouped`, `.list-row`, `.chevron`, `.product-thumb` | grouped lists (History, additives) |
| `.score-value`, `.meter` (`--value: 62%`) | score number and part bars (always with numbers beside them) |
| `details > summary` | styled disclosure with chevron |
| `.skeleton`, `.skeleton-text` (`--w`), `.skeleton-block` (`--h`) | loading placeholders; mark the container `aria-busy="true"`, skeletons themselves `aria-hidden="true"` |
| `.disclaimer`, `.text-secondary`, `.text-sm`, `.text-xs`, `.h1`–`.h3` | text helpers |

## 10. Accessibility modes

| Mode | Behaviour |
|---|---|
| Dark (`prefers-color-scheme: dark`) | full token swap (§3); verdict "solid" states become light fills with dark text so they remain the brightest element |
| Reduced transparency | all glass → opaque surface colour; scan caption → solid black |
| Increased contrast (`prefers-contrast: more`) | glass opaque, stronger borders (9.26:1), secondary text darkened to ≥ 11:1 |
| Forced colours (Windows) | system colours win; verdicts, badges, chips and buttons get 2 px `CanvasText` borders; selected chip/tab use `Highlight` |
| Reduced motion | durations zero, no shimmer (§8) |
| Text size / 200 % zoom | all type in rem; components wrap; badges `nowrap` but rows wrap; only `.table-scroll` scrolls horizontally |
| Focus | 3 px `--color-focus` outline, 2 px offset (sits on the page background, so contrast is measured against bg/surface: ≥ 5.8:1) |

## 11. Notes for the team

- **Manifest colours:** `theme_color` and `background_color` `#FBF8F1` (blends the status bar and splash with the canvas); `<meta name="theme-color">` is `#FBF8F1` light and `#0E1424` dark. Owner: `mobile-pwa-expert`.
- **Welcome screen:** shown once per launch when the app opens on the scanner (`src/features/intro/IntroView.tsx`, flag in `src/lib/intro.ts`, sessionStorage). Gold sun mark, serif wordmark in accent, three short points, Exodus 16:4, one Continue button; tapping anywhere also continues. The camera is not requested until the user continues. Deep links (a product, History, etc.) skip it.
- **Icons** are original 24×24, 2 px stroke, round caps, `currentColor`. They're decorative by default (`aria-hidden="true"`); give `title` only when an icon stands alone (torch button, close). The text label next to a verdict/risk icon is always the accessible name.
- **App icon:** `public/icons/icon.svg` — the wheat ear in pale gold `#F4E3B0` on a celestial-blue gradient (`#3A5C99` → `#1E2A44`) with a soft gold halo. PNGs are rendered from it; the maskable and Apple icons are full-bleed (no alpha), the maskable artwork scaled into the 80 % safe zone.
