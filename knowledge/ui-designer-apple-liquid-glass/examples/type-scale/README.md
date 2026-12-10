# Example: HIG text styles as a web type scale (rem, Dynamic-Type-like scaling)

Files
- `type-scale.mjs` — holds the HIG iOS table (Large default size + leading, and AX2 size for each of the 11 text styles), generates `type-scale.css`, checks the CSS is not stale, then measures computed font sizes in Chromium at three root sizes.
- `type-scale.css` — generated tokens `--type-<style>-size / -leading / -weight` and `.t-<style>` helper classes.

## Mapping (default root 16 px, so 1 pt = 1 px)
| HIG style | Large size / leading | CSS at default | Grows to (root 32 px = 200 %) |
|---|---|---|---|
| Large Title | 34 / 41 | `calc(0.9297rem + 19.125px)` | 48.9 px (1.44x) |
| Title 1 | 28 / 34 | `calc(0.9961rem + 12.0625px)` | 43.9 px |
| Title 2 | 22 / 28 | `calc(1.1289rem + 3.9375px)` | 40.1 px |
| Title 3 | 20 / 25 | `calc(1.1289rem + 1.9375px)` | 38.1 px |
| Headline (600) | 17 / 22 | `1.0625rem` | 34 px (2x) |
| **Body** | 17 / 22 | `1.0625rem` | 34 px (2x) |
| Callout | 16 / 21 | `calc(1.0625rem - 1px)` | 33 px |
| Subhead | 15 / 20 | rem + small px term | 30.9 px |
| Footnote | 13 / 18 | rem + small px term | 27.9 px |
| Caption 1 | 12 / 16 | rem + small px term | 26.9 px |
| Caption 2 | 11 / 13 | `calc(0.8633rem - 2.8125px)` | 24.8 px (2.25x) |

Every size is wrapped in `max(11px, …)` (HIG iOS minimum 11 pt). Leading is unitless (`leading / size`), so it scales with the text.

Design decisions (Sable's, not Apple's):
- Two anchors per style — HIG **Large** at root 16 px and HIG **AX2** at root 16×33/17 px (where Body = 33 pt, about 2x). Solving `A·rem + B·px` through both points reproduces Apple's non-uniform growth: titles grow less than body, captions grow more (docs/03).
- Body and Headline are pure `rem` (B = 0), so body text always scales exactly with the user's setting.
- WCAG 1.4.4 (resize text to 200 %) is still met by browser zoom, which scales px and rem alike. With text-only enlargement the titles intentionally grow less than 2x, as in Apple's tables; check headline wrapping at 320 px.
- Weights: only 400 and 600 (HIG: avoid Ultralight/Thin/Light). Emphasized variants: Semibold for Headline-and-below, Bold for titles.

## How it was verified (2026-12-10)
Run in `/tmp/claude-0/s/945604994895/scratchpad/ui-designer-apple-liquid-glass/type-scale/` with `node_modules` symlinked to the repo (Playwright 1.63, preinstalled Chromium):
```
$ node type-scale.mjs --write
wrote type-scale.css
$ node type-scale.mjs
type-scale.css matches the HIG table.
Large Title  root16: 34px (HIG 34)  rootAX2: 48px (HIG 48)  root32 (200%): 48.88px
Title 1      root16: 28px (HIG 28)  rootAX2: 43px (HIG 43)  root32 (200%): 43.94px
...
Body         root16: 17px (HIG 17)  rootAX2: 33px (HIG 33)  root32 (200%): 34px
...
Caption 2    root16: 11px (HIG 11)  rootAX2: 24px (HIG 24)  root32 (200%): 24.81px
All sizes within 0.5px of HIG.
exit=0
```
The generated `type-scale.css` was copied back here unchanged. Not verified: how iOS Safari maps the system Dynamic Type setting to the web root size (docs/03) — test on a device.
