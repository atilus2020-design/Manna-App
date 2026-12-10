# Accessibility (Apple HIG)
Source: https://developer.apple.com/design/human-interface-guidelines/accessibility
Retrieved: 2026-12-10

Read from `https://developer.apple.com/tutorials/data/design/human-interface-guidelines/accessibility.json`.

An accessible interface is **intuitive** (familiar, consistent), **perceivable** (no single channel for information) and **adaptable** (system features and personal settings).

## Vision
- Support larger text: ideally **at least 200 %** enlargement (140 % on watchOS); Dynamic Type or custom UI.
- Default/minimum text: iOS 17 pt / 11 pt.
- Contrast (WCAG AA values used by Accessibility Inspector): up to 17 pt → 4.5:1; 18 pt → 3:1; bold → 3:1 (WCAG itself requires 14 pt bold for the 3:1 rule — use WCAG on the web). Check light and dark; offer a higher-contrast scheme under Increase Contrast if defaults fall short.
- Prefer system colours (they adapt to Increase Contrast and appearance).
- **Convey information with more than colour** (red-green, blue-orange are hard pairs); add shapes/icons.
- Describe the UI for VoiceOver.

## Hearing
- Don't rely on audio alone; pair audio cues with haptics and visual cues.

## Mobility
| Platform | Default control | Minimum control |
|---|---|---|
| iOS, iPadOS | 44x44 pt | 28x28 pt |
- Spacing: ~**12 pt** padding around bezelled elements, ~**24 pt** around borderless ones.
- Simple gestures for frequent tasks; **always offer an on-screen alternative to gestures** (e.g. a button besides swipe-to-dismiss).
- Label elements so **Voice Control** works (ties to WCAG 2.5.3).
- Support VoiceOver, Switch Control, Full Keyboard Access; don't override system keyboard shortcuts.

## Cognitive
- Keep actions simple and familiar; prefer system gestures.
- **Minimise time-boxed UI** (auto-dismissing views); prefer explicit dismissal.
- No autoplay audio/video without controls.
- Reduce Motion: cut automatic/repetitive animation, zoom, scale, peripheral motion; use fades.
- Assistive Access: one interaction per screen, remove non-critical flows, **ask for confirmation twice** for hard-to-recover actions.

## For Manna (interpretation)
- Primary actions ≥ 44x44 CSS px (agent rule matches the HIG default; WCAG 2.5.8 Target Size was not part of this retrieval — check it separately before citing a WCAG number).
- "Waiting politely" countdown must not auto-dismiss the result; toasts like "Saved" are status text that can stay, not timed popups that carry essential info.
- Swipe-to-dismiss sheets always also have a visible Close/Skip button.
- Every verdict: icon + word + colour; haptic only as a supplement.
