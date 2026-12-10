# Knowledge: ui-designer-apple-liquid-glass (Sable)

Reference notes from official sources and worked examples for Manna's visual design in an Apple Liquid Glass style, kept accessible on the web. All retrieved **2026-12-10**.

## docs/
| File | What it is for | Sources | Retrieved |
|---|---|---|---|
| [01-liquid-glass-and-materials.md](docs/01-liquid-glass-and-materials.md) | What Liquid Glass is, regular vs clear, 35 % dimming, sparing use, chrome-only, how Manna approximates it on the web | HIG Materials; Apple Liquid Glass overview; Adopting Liquid Glass | 2026-12-10 |
| [02-color-and-dark-mode.md](docs/02-color-and-dark-mode.md) | Colour meaning, inclusive colour, Liquid Glass colour, light/dark/increased-contrast variants, Dark Mode 4.5:1 min / 7:1 target | HIG Color; HIG Dark Mode | 2026-12-10 |
| [03-typography-dynamic-type.md](docs/03-typography-dynamic-type.md) | Default/min sizes, weights, iOS text-style table, Dynamic Type sizes xSmall–AX5 | HIG Typography | 2026-12-10 |
| [04-app-icons.md](docs/04-app-icons.md) | Layered icons, shape/masking, design rules, appearances, 1024 px spec, what applies to a PWA | HIG App icons | 2026-12-10 |
| [05-wcag-contrast-and-web-fallbacks.md](docs/05-wcag-contrast-and-web-fallbacks.md) | WCAG 1.4.3 and 1.4.11 thresholds and formulas, HIG contrast table vs WCAG, control sizes, `prefers-reduced-transparency` support (none on iOS Safari) | W3C Understanding 1.4.3, 1.4.11; HIG Accessibility; MDN | 2026-12-10 |
| [06-motion-and-layout.md](docs/06-motion-and-layout.md) | Purposeful/optional motion, Reduce Motion list, hierarchy, controls vs content, safe areas, size classes | HIG Motion; HIG Layout | 2026-12-10 |

## examples/
| Path | What it shows | Verified |
|---|---|---|
| [examples/glass-card/](examples/glass-card/README.md) | Glass card tokens with solid fallback (`@supports`, reduced transparency, more contrast) + `contrast.mjs` WCAG checker over worst-case backdrops + Chromium render check | Ran `node contrast.mjs` (all as expected, exit 0) and `node render-check.mjs` |
| [examples/type-scale/](examples/type-scale/README.md) | HIG text styles mapped to rem with Dynamic-Type-like non-uniform scaling; generator + Chromium measurement | Ran `node type-scale.mjs` (all sizes within 0.5 px of HIG, exit 0) |
| [examples/app-icon-checklist.md](examples/app-icon-checklist.md) | App-icon spec checklist with a filled example | Design spec, no code |

## Fetch notes
- Apple HIG and developer pages were read from their DocC JSON (`developer.apple.com/tutorials/data/...json`) because the HTML pages render client-side.
- w3.org and developer.mozilla.org were blocked by the network proxy for direct fetch and were read through FireCrawl.
- Not fetched: Apple Newsroom Liquid Glass announcement (www.apple.com blocked by the proxy). No content from it is used.
