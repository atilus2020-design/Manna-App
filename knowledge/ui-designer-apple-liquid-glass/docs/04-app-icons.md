# App icons (Apple HIG)
Source: https://developer.apple.com/design/human-interface-guidelines/app-icons
Retrieved: 2026-12-10

Read from `https://developer.apple.com/tutorials/data/design/human-interface-guidelines/app-icons.json`. Page change log: "October 28, 2026 Added guidance for app icon format options", "June 8, 2026 Refined guidance for Liquid Glass", "June 9, 2025 Updated guidance to reflect layered icons...".

## Layers and Liquid Glass
- iOS/iPadOS/macOS/watchOS icons = a background layer + one or more foreground layers; the system adds Liquid Glass effects (specular highlights, refraction, translucency) that adapt to size and system version.
- Built in **Icon Composer** (ships with Xcode): define background, place foreground layers, apply effects, annotate default/dark/mono variants, preview, export.
- Prefer **clearly defined edges** on foreground shapes (no soft/feathered edges). Vary opacity across foreground layers for depth.
- Background: solid colour or gradient (Icon Composer supports both). If you import a background it must be **full-bleed and opaque**.
- Prefer vector layers (SVG/PDF); convert text to outlines; PNG for raster/mesh gradients.

## Formats
- Either a non-layered bitmap (e.g. PNG) or a layered Icon Composer file. With a bitmap, the system tries to split it into two layers itself and only applies glass to "large, simple shapes" — not text or thin lines.

## Shape
- iOS/iPadOS/macOS: provide **square, unmasked** layers; the system applies the rounded corners. Pre-masked layers make edges jagged and break specular highlights.
- Keep primary content centred so masking doesn't truncate it. Use the grids in Apple Design Resources templates.

## Design
- Simple, one core idea, few shapes; simple background; don't fill the canvas.
- Consider filled, overlapping shapes (with transparency) for depth.
- Text only if essential (it doesn't localise or support accessibility; the app name is shown nearby anyway). No "Play"/"New" words.
- Prefer illustrations to photos; don't replicate UI components or screenshots; avoid very thin lines and sharp corners.
- **Don't use replicas of Apple hardware.**
- Let the system do blur/shadow/bevel/glow; custom static effects conflict with dynamic system ones.

## Appearances
- Home Screen icon appearances: default, dark, clear, tinted (spec table lists: Default, dark, clear light, clear dark, tinted light, tinted dark). System auto-generates any you don't provide.
- Keep core features the same across appearances; base dark on light; avoid excessively bright images in dark; colour backgrounds give the most contrast in dark icons.
- Alternate icons need their own dark, clear and tinted variants.

## Specifications
| Platform | Layout shape | After masking | Layout size |
|---|---|---|---|
| iOS, iPadOS, macOS | Square | Rounded rectangle | 1024x1024 px |
| visionOS | Square | Circular | 1024x1024 px |
| watchOS | Square | Circular | 1088x1088 px |
| tvOS | Rectangle (landscape) | Rounded rectangle | 800x480 px |

Colour spaces: sRGB, Gray Gamma 2.2, Display P3 (not visionOS). The system scales down for Settings, notifications etc.

## For Manna (PWA) — interpretation
- A PWA installed from Safari ("Add to Home Screen") uses web icons (`apple-touch-icon`, manifest icons), not an Icon Composer file, so the system Liquid Glass layering described above is not something Manna can supply. The HIG rules on simplicity, square unmasked art, centred content and no baked-in effects still apply and fit Android's maskable icon too. Manifest/maskable specifics belong to `mobile-pwa-expert` (see docs/03-pwa-installability.md).
- Agent rule: original artwork only — no Apple assets, SF Symbols artwork or hardware replicas.
- See examples/app-icon-checklist.md.
