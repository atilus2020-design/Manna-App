# Liquid Glass and materials (Apple HIG)
Source: https://developer.apple.com/design/human-interface-guidelines/materials
Source: https://developer.apple.com/documentation/technologyoverviews/liquid-glass
Source: https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass
Retrieved: 2026-12-10

How retrieved: the HIG pages are client-rendered; the content was read from Apple's DocC JSON behind each page (`https://developer.apple.com/tutorials/data/design/human-interface-guidelines/materials.json`, `.../documentation/TechnologyOverviews/liquid-glass.json`, `.../adopting-liquid-glass.json`). Materials page change log: "June 9, 2025 Added guidance for Liquid Glass", "September 9, 2025 Updated guidance for Liquid Glass". Apple's newsroom announcement (www.apple.com) was blocked by the network proxy and was not read.

## What Liquid Glass is
- Apple platforms have two kinds of material: **Liquid Glass** and **standard materials**.
- Liquid Glass is "a distinct functional layer for controls and navigation elements — like tab bars and sidebars — that floats above the content layer". Content scrolls and "peeks through" beneath it.
- Standard materials (ultra-thin, thin, regular (default), thick on iOS/iPadOS) are for visual separation *inside* the content layer, e.g. app backgrounds.
- Liquid Glass has no colour of its own; it takes colour from the content behind it (see 02-color-and-dark-mode.md, "Liquid Glass color").

## Rules Sable must follow (Apple's guidance)
1. **Don't use Liquid Glass in the content layer.** Exception: transient interactive controls in content (sliders, toggles) take a glass look only while being activated.
2. **Use it sparingly.** Limit to "the most important functional elements"; overuse in many custom controls "distract[s] from that content".
3. **Two variants:**
   - *Regular*: blurs and adjusts luminosity of what is behind. Use when background might hurt legibility or when a component has a lot of text (alerts, sidebars, popovers). Most system components use it.
   - *Clear*: highly translucent; only for components over visually rich media (photos, video).
   - For clear glass over **bright** content, Apple suggests "a dark dimming layer of 35% opacity". Not needed over dark content.
4. **Accessibility settings change the material.** People can pick a preferred glass look, or turn on **Reduce Transparency** / **Increase Contrast**; the material's appearance changes in response. Test with those settings and with Reduce Motion ("Translucency and fluid morphing animations ... can adapt to people's needs").
5. **Legibility when content scrolls under controls:** Apple uses a *scroll edge effect* that blurs/reduces opacity of content under bars instead of a solid or semi-opaque background under controls (Layout page: "Instead of applying a solid or semi-opaque background color beneath controls, use a scroll edge effect").
6. **Concentric shapes:** "the shape of the hardware informs the curvature, size, and shape of nested interface elements" — use rounded shapes concentric with their containers (`ConcentricRectangle` in SwiftUI).
7. **Remove custom backgrounds on bars** (tab bars, toolbars) so they don't fight the material.
8. **Every icon gets an accessibility label** ("Provide an accessibility label for every icon").
9. **Tab bars float** above content at the bottom on iOS and can minimise on scroll (`TabBarMinimizeBehavior`).
10. **Vibrancy:** on materials, use vibrant label colours; avoid `quaternaryLabel` on thin/ultraThin materials ("the contrast is too low"). Thicker = more opaque = better contrast for fine text; thinner = more context.
11. **Performance:** "Performance test your app across platforms."

## Translating to Manna (web PWA) — Sable's interpretation, not Apple text
- The web has no Liquid Glass API. The closest analogue is a translucent fill + `backdrop-filter: blur() saturate()`. That is an approximation of the *regular* variant only; Manna should not attempt the *clear* variant for UI chrome because body content (product cards, text) is not "visually rich media" — the exception is the scan overlay over the live camera feed, where the 35 % dark dimming advice applies.
- Glass only on chrome: tab bar, top bar, sheets, scan overlay. Never behind paragraphs (matches the agent rule and Apple rule 1).
- Reduce Transparency has a web media query (`prefers-reduced-transparency`) but per MDN it is **not supported in Safari or iOS Safari** (see 05-wcag-contrast-and-web-fallbacks.md). So on iPhone the glass must stay legible with no fallback: choose fill opacity so text passes 4.5:1 even over a worst-case black or white backdrop (see examples/glass-card).
- `prefers-contrast: more` is the web hook for Increase Contrast; switch to the solid fallback there too.
- Keep blur cost bounded on mid-range Android: one blurred layer per screen region, small radius, no animated blur (Apple's Reduce Motion list also says "Avoiding animating into and out of blurs").
