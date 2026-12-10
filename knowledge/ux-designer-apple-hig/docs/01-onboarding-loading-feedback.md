# Onboarding, Loading and Feedback (Apple HIG)
Source: https://developer.apple.com/design/human-interface-guidelines/onboarding
Source: https://developer.apple.com/design/human-interface-guidelines/loading
Source: https://developer.apple.com/design/human-interface-guidelines/feedback
Retrieved: 2026-12-10

Read from the DocC JSON behind each page (`https://developer.apple.com/tutorials/data/design/human-interface-guidelines/<page>.json`); the HTML pages render client-side.

## Onboarding
- If onboarding is needed, make it **"fast, fun, and optional"**. It comes after launch, not as part of it.
- **Teach through interactivity**: let people perform the task rather than read about it.
- Prefer **context-specific tips** near the relevant UI over one big up-front flow.
- A prerequisite flow must be brief and not require memorising much; teaching too much makes people less likely to remember.
- **Optional tutorial**: if people skip it, **don't show it again on later launches**, but keep it easy to find (help / settings).
- Teach the app, not the device/system.
- Splash screen only if necessary and only long enough to absorb at a glance.
- Don't make people wait for large downloads before they can start.
- Avoid licensing/legal text inside onboarding (if unavoidable, integrate in a balanced way).
- **Postpone non-essential setup**; provide reasonable defaults so most people can start immediately.
- Ask for permissions (private data/resources) in onboarding only if the app needs them to function, so you can explain why; otherwise ask when the feature is first used.
- Ask for ratings/purchases only after people have experienced the app.

## Loading
- "The best content-loading experience finishes before people become aware of it."
- **Show something as soon as possible** (placeholder text/graphics) — a blank screen reads as a bug.
- Let people do other things while loading.
- Long waits: show something useful (tips), estimate remaining time accurately.
- **Determinate** progress indicator when duration is known, **indeterminate** when not.

## Feedback
Feedback communicates status, success/failure, warnings about negative consequences, and chances to fix mistakes. Match **delivery to significance**: passive status for status, interruption only for things like data loss.
- **Make all feedback accessible**: combine colour, text, sound and haptics so it works on silent, when looking away, and with VoiceOver.
- Put **status near the items it describes** (Mail shows update status in its toolbar).
- **Alerts for critical, ideally actionable information only**; overuse dilutes them.
- Warn before **unexpected, irreversible** data loss; don't warn when data loss is the expected result (Finder doesn't confirm every trash).
- Confirm completion of significant tasks only when it matters (Apple Pay); people expect success and mostly need to know about failure.
- **When a command can't be carried out, say why** (Maps: can't route from a place to itself).

## For Manna (interpretation)
- First-run allergy setup should be skippable in one tap, never re-shown after skip, reachable from Settings, with "no allergies selected" as a working default (HIG: optional + reasonable defaults).
- Camera permission: ask when the person first taps "Scan" / "Turn on camera", with an explanation, not on first launch (HIG: ask at first use unless the app can't function without it; Manna works without the camera via manual barcode entry).
- Result screen: show skeleton/placeholder immediately after a scan; allergy verdict replaces it as soon as data arrives (target ≈ 2 s).
- Rate-limited queue ("Waiting politely…") is status, not an alert: show it inline near the result with a countdown (determinate) and a Cancel.
- "Contains" verdict deserves the strongest feedback (role="alert", icon + text + haptic); "None of your allergens are listed" is passive status.
