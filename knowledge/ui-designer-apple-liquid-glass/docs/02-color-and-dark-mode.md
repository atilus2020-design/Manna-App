# Color and Dark Mode (Apple HIG)
Source: https://developer.apple.com/design/human-interface-guidelines/color
Source: https://developer.apple.com/design/human-interface-guidelines/dark-mode
Retrieved: 2026-12-10

Read from the DocC JSON behind each page (`https://developer.apple.com/tutorials/data/design/human-interface-guidelines/color.json`, `.../dark-mode.json`).

## Color: best practices
- **One colour, one meaning.** "Avoid using the same color to mean different things" — e.g. if brand colour marks interactive text, don't also use it for non-interactive text.
- **Every custom colour needs light, dark, and increased-contrast variants** ("supply light and dark variants, and an increased contrast option for each variant that provides a significantly higher amount of visual differentiation"). Even a single-appearance app should provide both "to support Liquid Glass adaptivity".
- Test under bright sun and dim light (colours look darker/muted outdoors, brighter/saturated in the dark) and on True Tone / P3 displays.
- Colours behind or on translucent elements (toolbars) look different; account for it.

## Inclusive color
- "Avoid relying solely on color to differentiate between objects, indicate interactivity, or communicate essential information." Use text labels or glyph shapes too.
- Red/green and blue/orange pairings are hard for colour-blind people (Accessibility page).
- Colour meaning varies by culture: "red communicates danger in some cultures, but has positive connotations in other cultures".

## System colours
- Don't hard-code system colour values; they change between releases. Use semantic colours by purpose (label, secondaryLabel, tertiaryLabel, quaternaryLabel, placeholderText, separator, opaqueSeparator, link; backgrounds systemBackground / secondary / tertiary and the grouped set).
- Don't redefine semantics (e.g. don't use separator colour for text).

## Liquid Glass color
- Glass has no inherent colour; it takes colour from what's behind it. Small elements (toolbars, tab bars) flip between light and dark glass depending on content; symbols/text on them are monochrome by default, getting "darker when the underlying content is light, and lighter when it's dark". Large elements (sidebars) are more opaque.
- **Apply colour sparingly**; reserve it for status indicators or primary actions. "To emphasize primary actions, apply color to the background rather than to symbols or text" (that's how prominent buttons such as Done are drawn). "Refrain from adding color to the background of multiple controls."
- Colourful content → prefer monochrome tab bars/toolbars or an accent with enough differentiation. Monochrome content → brand colour as accent works well.
- Make sure the **resting state** (top of scroll) is legible even if colourful content sometimes scrolls under controls.

## Dark Mode
- Don't offer an app-only appearance switch; follow the system setting (Auto can flip it while the app is running).
- Dark palette = dimmer backgrounds, brighter foregrounds; "not necessarily inversions" of the light colours.
- **Contrast:** "At a minimum, make sure the contrast ratio between colors is no lower than 4.5:1. For custom foreground and background colors, strive for a contrast ratio of 7:1, especially in small text."
- Test Dark Mode with Increase Contrast and Reduce Transparency, separately and together — dark text on dark backgrounds can lose legibility.
- Soften white backgrounds of content images in Dark Mode (slightly darken) so they don't glow.
- Icons: design separate light/dark variants if needed (e.g. a thin outline that's only needed on one background).
- iOS uses **base** and **elevated** background sets in Dark Mode; elevated (brighter) for foreground layers like sheets/popovers to show depth.

## For Manna
- The repo already has light/dark tokens in `src/styles/tokens.css` with contrast numbers in comments; keep the HIG target of 7:1 for small custom text where possible and never below 4.5:1.
- Verdict and risk colours always pair with an icon and a word (both HIG "inclusive color" and WCAG 1.4.1).
- Sheets in dark mode should sit on an "elevated" (lighter) surface than the page.
- Add a `prefers-contrast: more` variant for each token (the web equivalent of Apple's "increased contrast option").
