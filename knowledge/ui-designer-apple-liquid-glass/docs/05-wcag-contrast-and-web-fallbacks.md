# Contrast (WCAG 2.2 SC 1.4.3, 1.4.11), HIG contrast table, and web transparency fallback
Source: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
Source: https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html
Source: https://developer.apple.com/design/human-interface-guidelines/accessibility
Source: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-transparency
Retrieved: 2026-12-10

w3.org and developer.mozilla.org were blocked for direct fetch by the network proxy; both were read through the FireCrawl scrape tool. MDN is not a standards body but is the browser-vendor-maintained reference; it is used only for browser support of one media feature.

## SC 1.4.3 Contrast (Minimum) — Level AA
- Text and images of text: **at least 4.5:1**.
- **Large-scale text: at least 3:1.** Large scale = at least **18 pt, or 14 pt bold** (≈ **24 px** and **18.5 px** bold; "1pt = 1.333px").
- No requirement for: inactive UI components, pure decoration, invisible text, text in a picture with significant other content, logotypes.
- Thresholds are **not rounded**: "4.499:1 would not meet the 4.5:1 threshold".
- Measure against the specified background in normal use; if none is specified, white is assumed; failing to specify a background when text colour is specified is a failure (Note 4).
- Applies to placeholder text, hover text and focus-state text too.
- Brand guidelines do **not** exempt text (only logos/logotypes are exempt).
- Background images with insufficient contrast fail (F83).

### Formulas (glossary)
- Contrast ratio = **(L1 + 0.05) / (L2 + 0.05)**, L1 = lighter. Range 1:1 to 21:1.
- Relative luminance (sRGB): `L = 0.2126 R + 0.7152 G + 0.0722 B`, where each channel `c = c8/255`, then `c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)^2.4`. (Before May 2021 the threshold read 0.03928; "no practical effect".)

## SC 1.4.11 Non-text Contrast — Level AA
- **3:1 against adjacent colour(s)** for: (a) visual information needed to identify UI components and their **states** (except inactive components, or unmodified user-agent styling); (b) parts of graphics required to understand content (icons without text, chart lines, pie slices).
- No border is required if the control is identifiable by its text/icon; but if the boundary is the only cue, it must be 3:1. A **focus indicator** still needs sufficient contrast. W3C examples: grey `#949494` on white = 3:1; input border `#767676` on white passes.
- State indicators can be measured against the component's own colour (check `#E5E5E5` on purple `#6221EA` = 5.6:1).
- Hue-only state changes are a 1.4.1 Use of Color problem; yellow `#FFF000` on white = 1.2:1 fails 1.4.11.
- **Gradients/translucency:** identify the needed object, take the central colour of its area; ask "if you remove the adjacent color which does not have sufficient contrast, can you still identify and understand the graphical object?" Same 2.999 not-rounded rule.
- Thin lines can render fainter due to anti-aliasing; authors are encouraged to exceed the minimum.

## Apple HIG Accessibility — contrast and size table (WCAG AA values Apple's Accessibility Inspector uses)
| Text size | Weight | Minimum ratio |
|---|---|---|
| Up to 17 pt | All | 4.5:1 |
| 18 pt | All | 3:1 |
| All | Bold | 3:1 |

- Note Apple's "All / Bold → 3:1" row is looser than WCAG, where bold text needs 14 pt to count as large. **Manna is a web app judged by WCAG: use WCAG's rule.**
- If the default scheme doesn't meet the minimums, Apple asks at least for a higher-contrast scheme under Increase Contrast; check both light and dark.
- Control size: iOS default 44x44 pt, minimum 28x28 pt. Spacing: about 12 pt around bezelled elements, about 24 pt around borderless ones.
- Reduce Motion: reduce automatic/repetitive animation, zooming, scaling, peripheral motion; tighten springs; replace x/y/z transitions with fades; avoid animating depth and blurs.

## `prefers-reduced-transparency` (MDN)
- Values: `no-preference`, `reduce`. Status: **Experimental, "Limited availability", not Baseline.**
- Support (MDN table): Chrome/Edge 118+, Chrome Android 118+, Samsung Internet 25+, Opera 104+. **No support: Safari, Safari on iOS, WebView on iOS, Firefox** (Firefox 113 behind a flag).
- OS settings it reflects: Windows Transparency effects; macOS and iOS "Reduce transparency".

## Consequences for Manna (interpretation)
1. On iPhone, the Reduce Transparency setting cannot be detected from CSS. Glass fills must therefore pass 4.5:1 for their text **over the worst-case backdrop** (pure black and pure white, i.e. ignore any help from blur).
2. Use `@supports (backdrop-filter: ...)` to only go translucent when blur works, `prefers-reduced-transparency: reduce` and `prefers-contrast: more` to go solid.
3. Check translucent composites with the alpha-composite formula `c = a*fg + (1-a)*bg` per sRGB channel before computing luminance (approximation; real blur averages the backdrop, which only helps).
4. Focus rings and control borders: 3:1 against what is adjacent, in both schemes.
See examples/glass-card for a runnable checker.
