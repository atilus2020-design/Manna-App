# Example: glass card spec with solid fallback and a contrast proof

Files
- `glass-card.css` — tokens (light + dark) and the `.glass-card` rule: solid by default, translucent + `backdrop-filter` only inside `@supports`, solid again under `prefers-reduced-transparency: reduce` or `prefers-contrast: more`.
- `contrast.mjs` — parses `glass-card.css`, alpha-composites translucent fills over worst-case black and white backdrops, and checks every pair against WCAG 2.2 (4.5:1 text, 3:1 non-text). Never rounds before comparing (W3C: "4.499:1 would not meet"). Exits 1 on any unexpected result.
- `render-check.mjs` — loads the CSS in Chromium (Playwright library) and prints the computed fill and backdrop-filter in light, dark and `contrast: more`.

Why the worst-case backdrop: MDN lists `prefers-reduced-transparency` as unsupported in Safari and iOS Safari, so on iPhone the fill alpha alone must keep text legible (docs/05). Blur only averages the backdrop, so passing over pure black and pure white is a safe upper bound.

Finding worth keeping: Apple's "35% dimming layer" for clear glass over bright content (docs/01) gives white text only **2.44:1** over a white backdrop. That's fine for large symbols on photos in Apple's context but fails WCAG for small text; Manna's scan chip needs at least **0.54** black (the spec uses 0.6 → 5.74:1). The pair is kept in the script as a documented, expected FAIL.

## How it was verified (2026-12-10)

Copied to `/tmp/claude-0/s/945604994895/scratchpad/ui-designer-apple-liquid-glass/` and run with Node 22:

```
$ node contrast.mjs
== light ==
PASS  16.75:1 >= 4.5  Body text on SOLID fallback  [16.75]
PASS  9.26:1 >= 4.5  Secondary text on SOLID fallback  [9.26]
PASS  10.43:1 >= 4.5  Body text on GLASS (worst backdrop)  [black 10.43, white 16.75]
PASS  5.77:1 >= 4.5  Secondary text on GLASS (worst backdrop)  [black 5.77, white 9.26]
PASS  6.39:1 >= 3  Focus ring vs solid card (1.4.11)  [6.39]
PASS  5.82:1 >= 3  Focus ring vs page bg (1.4.11)  [5.82]
PASS  7.35:1 >= 4.5  Primary button label on accent  [7.35]
PASS  5.74:1 >= 4.5  White text on scan chip (60% dim, worst backdrop)  [black 21.00, white 5.74]
FAIL  2.44:1 >= 4.5  White text on HIG 35% dim (worst backdrop)  [...]  (expected FAIL, documented)  (min alpha for 4.5:1 = 0.54)
== dark ==
PASS  14.88:1 >= 4.5  Body text on SOLID fallback  [14.88]
PASS  9.10:1 >= 4.5  Secondary text on SOLID fallback  [9.10]
PASS  7.77:1 >= 4.5  Body text on GLASS (worst backdrop)  [black 15.95, white 7.77]
PASS  4.76:1 >= 4.5  Secondary text on GLASS (worst backdrop)  [black 9.76, white 4.76]
PASS  7.75:1 >= 3  Focus ring vs solid card (1.4.11)  [7.75]
PASS  8.88:1 >= 3  Focus ring vs page bg (1.4.11)  [8.88]
PASS  9.02:1 >= 4.5  Primary button label on accent  [9.02]
PASS  5.74:1 >= 4.5  White text on scan chip (60% dim, worst backdrop)  [black 21.00, white 5.74]
FAIL  2.44:1 >= 4.5  White text on HIG 35% dim (worst backdrop)  [...]  (expected FAIL, documented)
All results as expected.
exit=0
```
Cross-check: `#15201a` on `#ffffff` = 16.75:1 matches the value already recorded in `src/styles/tokens.css`.

```
$ node render-check.mjs        # node_modules symlinked to the repo's
{"colorScheme":"light"} -> rgba(255, 255, 255, 0.8) | blur(20px) saturate(1.6)
{"colorScheme":"dark"} -> rgba(28, 33, 30, 0.8) | blur(20px) saturate(1.6)
{"colorScheme":"light","contrast":"more"} -> rgb(255, 255, 255) | none
```
Not verified here: `prefers-reduced-transparency: reduce` (Playwright's emulation options cover colorScheme, reducedMotion, forcedColors and contrast, not transparency — see qa-engineer docs), and real rendering on iOS Safari / mid-range Android (needs devices).

Note the dark secondary text has the thinnest margin (4.76:1 over a white backdrop). If the dark glass alpha is ever lowered below 0.8, re-run the script.
