# Writing / UX writing (Apple HIG)
Source: https://developer.apple.com/design/human-interface-guidelines/writing
Retrieved: 2026-12-10

Read from `https://developer.apple.com/tutorials/data/design/human-interface-guidelines/writing.json`.

## Getting started
- **Voice**: decide who you're talking to and what they should feel; keep a list of common terms and use them consistently.
- **Tone** varies with context: direct and serious for problems, light for success.
- **Be clear**: every word earns its place; read it aloud.
- **Write for everyone**: plain language, no jargon, no gendered terms; write with accessibility and localisation in mind.

## Best practices
- Put the most important information first; split multiple ideas across screens.
- **Action-oriented**: active voice; button and link labels are usually verbs. "Send" beats "Let's do it!". Links: no "Click here"; use descriptive phrases (matters for screen readers).
- **Language patterns**: consistency builds familiarity.
- **Capitalisation**: choose title or sentence case per element type and apply consistently (title case more formal, sentence case more casual).
- **Multi-step flows**: start with "Get Started"; use either specific next-step labels or "Continue"/"Next" consistently; finish with "Done".
- **Possessives sparingly** ("Favorites" not "Your Favorites"). **Avoid "we"** — unclear who it is, especially in errors: "We're having trouble loading this content" → "Unable to load content".
- Describe gestures correctly per device ("tap", not "click", on touch).
- **Empty states**: welcome, educate, give a clear next step and a button/link; don't put crucial info there (empty states are temporary).
- **Error messages**: show close to the problem, no blame, say how to fix it. "Choose a password with at least 8 characters" beats "That password is too short". No "oops!"/"uh-oh". If many people hit the same error, rethink the interaction.
- **Delivery method** by urgency and importance (notification, alert, action sheet).
- **Settings labels**: plain; if needed, explain what it does when on.
- Direct people to settings with a link/button, not a description of where it is.
- **Text fields**: clear labels plus hint/placeholder ("name@example.com"); errors next to the field telling people how to fix it: "Use only letters for your name" beats "Don't use numbers or symbols"; avoid robotic "Invalid name".

## For Manna (interpretation)
- Voice: calm, plain, trustworthy — a friend reading a label with you in a busy aisle.
- Term list (keep consistent): "allergens", "Contains", "May contain", "None of your allergens are listed", "check the label", "Not medical advice", "Data from Open Food Facts (ODbL)".
- **Conflict to resolve**: current `docs/design/content.md` uses "We couldn't find this product"; HIG advises against "we" in errors. Proposed: "Product not found" (heading) + body naming the barcode and next step. See examples/error-empty-states.md.
- Never say "safe" (agent rule). That also follows HIG "don't mask severity" — we cannot know.
- Sentence case for buttons, headings and alerts (one rule, applied everywhere).
