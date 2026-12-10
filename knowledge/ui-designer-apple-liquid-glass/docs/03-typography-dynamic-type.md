# Typography and Dynamic Type (Apple HIG)
Source: https://developer.apple.com/design/human-interface-guidelines/typography
Retrieved: 2026-12-10

Read from `https://developer.apple.com/tutorials/data/design/human-interface-guidelines/typography.json`.

## Legibility
| Platform | Default size | Minimum size |
|---|---|---|
| iOS, iPadOS | 17 pt | 11 pt |
| macOS | 13 pt | 10 pt |
| visionOS | 17 pt | 12 pt |
| watchOS | 16 pt | 12 pt |
| tvOS | 29 pt | 23 pt |

- Avoid Ultralight, Thin and Light weights; prefer Regular, Medium, Semibold, Bold.
- Minimise the number of typefaces.
- When text size grows, keep the hierarchy; prioritise important content (tab titles needn't grow as much as body content).

## System fonts
- SF Pro is the iOS system font (also SF Compact, SF Mono, rounded variants; New York serif). Variable fonts with dynamic optical sizes; the system adjusts tracking at every size.
- Don't embed the system fonts; reference them (on the web: `-apple-system, system-ui`).
- Text styles = weight + size + leading per Dynamic Type size; they scale when people change text size or turn on Larger Text.

## Supporting Dynamic Type
- Layout must adapt to all sizes; turn on Larger Accessibility Text Sizes to test.
- Scale meaningful icons with text.
- Minimise truncation: show as much useful text at the largest accessibility size as at the largest standard size. Don't truncate in scrolling regions unless a full view exists.
- At large sizes switch inline layouts to stacked ones and reduce columns.
- Keep primary elements toward the top even at very large sizes.
- Accessibility page: support enlargement "by at least 200 percent".

## iOS text styles, default size "Large" (points; leading in points)
| Style | Weight | Size | Leading | Emphasized |
|---|---|---|---|---|
| Large Title | Regular | 34 | 41 | Bold |
| Title 1 | Regular | 28 | 34 | Bold |
| Title 2 | Regular | 22 | 28 | Bold |
| Title 3 | Regular | 20 | 25 | Semibold |
| Headline | Semibold | 17 | 22 | Semibold |
| Body | Regular | 17 | 22 | Semibold |
| Callout | Regular | 16 | 21 | Semibold |
| Subhead | Regular | 15 | 20 | Semibold |
| Footnote | Regular | 13 | 18 | Semibold |
| Caption 1 | Regular | 12 | 16 | Semibold |
| Caption 2 | Regular | 11 | 13 | Semibold |

### How Body scales (from the page's per-size tables)
| Size setting | xSmall | Small | Medium | **Large (default)** | xLarge | xxLarge | xxxLarge | AX1 | AX2 | AX3 | AX4 | AX5 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Body pt | 14 | 15 | 16 | **17** | 19 | 21 | 23 | 28 | 33 | 40 | 47 | 53 |
| Large Title pt | 31 | 32 | 33 | **34** | 36 | 38 | 40 | 44 | 48 | 52 | 56 | 60 |
| Caption 2 pt | 11 | 11 | 11 | **11** | 13 | 15 | 17 | 20 | 24 | 29 | 34 | 40 |

Note the scaling is **not uniform**: at AX5 Body is 53/17 = 3.1x but Large Title is only 60/34 = 1.8x. Big styles grow less than small ones. Apple notes sizes are based on 144 ppi @2x and 216 ppi @3x.

## For Manna (web) — interpretation
- 1 iOS point maps to 1 CSS px at the default 16 px root. So Body 17 pt = 1.0625rem. Sizing in `rem` makes text follow the browser's text-size setting. This is a web approximation, not Apple's API; how iOS Safari / the installed PWA maps the system Dynamic Type setting onto web text was **not covered by these sources** — verify on a device at AX sizes before relying on it.
- To mimic "large styles grow less", cap headings with `clamp()` or `min()` against a `rem` floor; never cap body text.
- Existing repo tokens already use `--text-base: 1.0625rem /* 17 — body */`. See examples/type-scale for the full mapping and a script that checks it.
