# Example: error and empty state set

Four states every Manna lookup must handle: product not found, offline, invalid barcode, rate-limited ("waiting politely"). Each lists trigger, copy, actions, delivery (inline vs alert), ARIA, focus, and the HIG/WCAG rule that drove the choice. It refines the error table in `docs/design/content.md`. Design spec — no code; acceptance criteria are written for `qa-engineer`.

Delivery rule for all four (HIG Alerts + Feedback, docs/01–02): **none of these is an alert**. They are status or input feedback shown in place, near what they describe. Alerts are kept for uncommon irreversible actions (e.g. Clear history).

---

## 1. Product not found (OFF returns no product for a valid barcode)
| Part | Copy / behaviour |
|---|---|
| h1 | Product not found |
| Body | Barcode {code} isn't in Open Food Facts yet. Check the numbers, or add the product so others can use it. |
| Primary | Scan again |
| Secondary | Add it to Open Food Facts (opens OFF in a new tab; link text says where it goes) |
| Tertiary | Type the barcode (focuses manual entry) |
| ARIA | View heading receives focus on navigation; no `role="alert"` (not urgent) |
| Why | HIG Writing: say what happened and the next step, no blame; avoid "we" — current content.md title "We couldn't find this product" → "Product not found" |

## 2. Offline
Two cases.

**2a. Offline, product not saved on the phone**
| Part | Copy / behaviour |
|---|---|
| h1 | You're offline |
| Body | {code} isn't saved on this phone yet. Connect to the internet to look it up. |
| Primary | Try again |
| Secondary | Open History |
| Auto-retry | When `online` fires, retry once automatically and announce "Back online. Looking up product…" (polite) |

**2b. Offline, saved copy exists**
- Show the saved result normally plus an inline chip "Saved copy · {date}" at the top of the result. No interruption.
- HIG Alerts: "Avoid showing an alert when your app starts… show cached or placeholder data and a nonintrusive label."

## 3. Invalid barcode (manual entry or decoded value fails length/check digit)
| Part | Copy / behaviour |
|---|---|
| Where | Inline, directly under the "Or type the barcode" field |
| Error text | Barcodes have 8, 12, 13 or 14 digits. This one has {n}. Check the numbers under the bars. |
| Check-digit failure | The last digit doesn't match. Check the numbers under the bars. |
| Field | `aria-invalid="true"`, `aria-describedby` → error id; error has an icon **and** text; border change is extra, not the only cue |
| When validated | On "Look up" and on blur — not on each keystroke |
| Focus | Stays in the field; caret kept; the error is announced via `role="alert"` on the error element (input error the person just caused) |
| Button | "Look up" stays enabled; pressing it with an invalid value shows the error (no unexplained disabled button) |
| Why | WCAG 3.3.1: item identified + described **in text**; 3.3.3: says how to fix. HIG Writing: "Show errors right next to the field, and instruct people how to enter the information correctly"; avoid robotic "Invalid barcode". Not native `setCustomValidity` bubbles (they don't zoom and may vanish — W3C 3.3.1 notes). |

## 4. Rate-limited: "Waiting politely"
Trigger: the client token bucket has no token (OFF asks ≤ 15 product reads/min; Manna budgets 10/min), or OFF returned 429/503 and backoff is running.

| Part | Copy / behaviour |
|---|---|
| Where | Inline in the result area, in place of the skeleton |
| Title | Waiting politely… |
| Body | Open Food Facts asks apps not to send too many requests at once. Looking this up in {s} seconds. |
| Progress | Determinate countdown (HIG Loading: determinate when the wait is known) |
| Action | Cancel (returns to Scan; queued request removed) |
| Live region | `role="status"` (polite). Announce once at start and once when lookup starts — **not every second** |
| Motion | Countdown ring respects reduced motion (numbers only) |
| Why | HIG Feedback: status, not an alert; HIG Writing: avoid "we" — content.md's "We'll look this up in {s} seconds" → "Looking this up in {s} seconds". HIG Accessibility: don't auto-dismiss; the state ends only when the lookup starts or the person cancels |

---

## Empty states (bonus, same rules)
| Screen | Title | Body | Action |
|---|---|---|---|
| History | No scans yet | Products you scan appear here and stay on this phone. | Scan a product |
| Compare | Compare up to 4 products | Add products from History or scan new ones. | Add product |
| Search in History, no match | No products match "{q}" | — | Clear search |

HIG Writing: empty states welcome, explain, give a button; don't put crucial info there.

## Acceptance criteria (for qa-engineer)
| # | Criterion |
|---|---|
| E1 | Not found: `getByRole('heading', { level: 1, name: 'Product not found' })` focused after navigation; buttons "Scan again" and link "Add it to Open Food Facts" present |
| E2 | Offline (Playwright `context.setOffline(true)` or `offline: true`): unsaved product shows "You're offline"; saved product shows result + "Saved copy" chip; no `alertdialog` |
| E3 | Invalid barcode "12345": error text visible next to field, input has `aria-invalid="true"` and `aria-describedby` pointing at it, focus still in the input |
| E4 | Rate-limited: with OFF mocked and the 11th request in a minute, `getByRole('status')` contains "Waiting politely" and the countdown; Cancel removes the queued request |
| E5 | axe: zero serious/critical violations in each state, light and dark |
| E6 | No copy in these states contains "we", "oops", "safe" or "invalid" (a simple text grep test over the rendered strings) |
