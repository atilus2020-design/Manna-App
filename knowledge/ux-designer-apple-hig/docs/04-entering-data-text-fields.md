# Entering data and Text fields (Apple HIG)
Source: https://developer.apple.com/design/human-interface-guidelines/entering-data
Source: https://developer.apple.com/design/human-interface-guidelines/text-fields
Retrieved: 2026-12-10

Read from the DocC JSON behind each page.

## Entering data
- Pre-gather what you can; support every input method.
- **Get information from the system** (settings, permission-based data) instead of asking.
- **Be clear about the data you need**: prompt inside the field (e.g. "username@company.com") or an introductory label ("Email"); prefill sensible defaults.
- Secure fields for sensitive data; never prefill passwords.
- **Offer choices instead of text entry** where possible (pickers, menus, lists).
- Support paste and drag-and-drop.
- **Validate dynamically**: check values as soon as entered and give feedback immediately; use a number formatter for numeric input.
- If data is required to proceed, make that clear — e.g. enable **Next/Continue only after** required data is entered.

## Text fields
- For small amounts of text (name, email); larger → text view.
- **Placeholder disappears when typing**, so also include a separate label.
- Size the field to the expected input.
- Stack multiple fields vertically, evenly spaced, consistent widths.
- Logical **tab/focus order**.
- **Validate when it makes sense**: email → on leaving the field; username/password → before leaving. Digits-only field → tell people if they enter non-digits.
- Show the **appropriate keyboard type** (numbers, URLs…).
- iOS: a **Clear button** at the trailing end; leading end shows the field's purpose, trailing end extra actions.

## For Manna (interpretation)
- Manual barcode entry (always visible, per agent rule): visible label "Or type the barcode", `inputmode="numeric"`, `autocomplete="off"`, `enterkeyhint="search"`, accept paste. Validate length/check digit on submit and on blur (not on every keystroke, which would announce errors mid-typing); show the error **next to the field** in text (WCAG 3.3.1, see docs/05).
- HIG "enable Continue only after required data" vs accessibility: a disabled submit gives no reason. Prefer an enabled "Look up" button that explains the problem on press; if the button is ever disabled, explain why in adjacent text. (Sable/Wren decision; record in docs/design/flows.md.)
- Allergy profile is choice-based (chips), not text — matches "offer choices instead of text entry".
