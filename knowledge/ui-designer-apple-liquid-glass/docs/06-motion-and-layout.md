# Motion and Layout (Apple HIG)
Source: https://developer.apple.com/design/human-interface-guidelines/motion
Source: https://developer.apple.com/design/human-interface-guidelines/layout
Retrieved: 2026-12-10

Read from the DocC JSON behind each page (`.../human-interface-guidelines/motion.json`, `.../layout.json`).

## Motion
- Add motion **purposefully**; gratuitous animation distracts and can cause physical discomfort.
- **Make motion optional**: never the only carrier of important information; pair with haptics/audio/text.
- Feedback motion should be realistic and follow the gesture (a view revealed by sliding down shouldn't be dismissed sideways).
- Brief and precise feedback animations; **avoid motion on frequent interactions**.
- **Let people cancel motion**; don't make them wait for an animation to finish, especially a repeated one.
- Liquid Glass movement responds more strongly to touch than to a trackpad (system behaviour).
- (visionOS-specific) avoid sustained oscillation around 0.2 Hz — included for completeness; not relevant to Manna.
- Reduce Motion (Accessibility page): cut automatic/repetitive animation, zoom, scale, peripheral motion; tighten springs; track gestures directly; don't animate z-depth; replace slides with fades; don't animate into/out of blurs.

## Layout
- **Visual hierarchy:** most important items near top and leading side; align to aid scanning; indent to show subordination; group with space, containers or separators; **progressive disclosure**.
- **Differentiate controls from content**: use Liquid Glass for controls; "Instead of applying a solid or semi-opaque background color beneath controls, use a scroll edge effect". Extend full-screen backgrounds under bars.
- **Adaptability**: handle screen sizes, orientation, Dynamic Island, Display Zoom, resizable windows, text-size changes, RTL and locale formats. Respect safe areas and margins.
- **Text-size changes**: stack horizontally adjacent views vertically, let rows grow, allow multi-line.
- **Size classes, not device type**, drive layout. Keep functionality the same across size classes; only the amount visible changes (e.g. tab bar → sidebar on wide).
- Test the largest and smallest layouts first.
- **Safe areas**: content and controls must not be covered by hardware features or bars.

## For Manna (interpretation)
- Web equivalents: `env(safe-area-inset-*)` with `viewport-fit=cover` for safe areas; `prefers-reduced-motion: reduce` → replace sheet slide-ups with fades and disable blur transitions; CSS container/media queries in place of size classes.
- Verdict first, then score, nutrition, chemicals, alternatives — matches "most important items near the top" and progressive disclosure.
- WCAG reflow at 320 px and 200 % zoom (agent rule) is the web analogue of "stack at large text sizes".
- Motion tokens should include a `--motion-scale` that drops to 0 under reduced motion so components share one switch.
