# Manna — voice, tone and microcopy

> Owner: **Wren**. Flows: [flows.md](flows.md). Data wording is checked with `nutrition-data-scientist`.
> This file is the source of truth for user-facing strings. The engineer should keep them in one module (e.g. `src/lib/copy.ts`) so they can be reviewed and translated.

## 1. Voice and tone

Manna sounds like **a calm friend who reads labels for a living**: clear, kind, brief, honest about what it doesn't know.

| Do | Don't |
|---|---|
| Lead with the answer: "Contains peanuts." | Bury it: "Based on our analysis, this product may…" |
| Short sentences, everyday words (reading age ~9–11) | Jargon, chemistry, scare words ("toxic", "poison", "dangerous") |
| Say where data comes from | Imply certainty |
| "Your allergens", "this phone" | "The user", "our servers" |
| Sentence case for everything | Title Case Buttons, ALL CAPS |
| Contractions ("we couldn't") | Blame ("you entered an invalid code") |
| Plain numbers: "62 out of 100" | Emoji in UI copy (icons do that job) |

### Hard rules

1. **Never use the word "safe"** (or "safe to eat", "allergy-free", "guaranteed", "healthy" as a claim about a product). Use "None of your allergens are listed" and "Always check the package label". Automated check: rendered DOM must not match `/\bsafe(ly|ty)?\b/i` in product views (this also rules out "food-safety"). The only exception is a regulator's own name or document title inside a citation link (e.g. "European Food Safety Authority").
2. **Not medical advice.** Risk text describes what regulators found, never what will happen to the reader's body.
3. **Name the source.** Every result: "Data from Open Food Facts (ODbL)". Every risk: a source link.
4. **Expand abbreviations:** "E250 (sodium nitrite)", "NOVA 4 (ultra-processed)".
5. **Colour never carries meaning alone**; the words below always appear with the icon.
6. Allergen lists use the user-facing labels, joined naturally: "peanuts", "peanuts and milk", "peanuts, milk and eggs".

### Allergen labels (`AllergenId` → label)

| id | Label (chip) | In a sentence |
|---|---|---|
| gluten | Gluten | gluten |
| crustaceans | Crustaceans | crustaceans |
| eggs | Eggs | eggs |
| fish | Fish | fish |
| peanuts | Peanuts | peanuts |
| soybeans | Soy | soy |
| milk | Milk | milk |
| nuts | Tree nuts | tree nuts |
| celery | Celery | celery |
| mustard | Mustard | mustard |
| sesame | Sesame | sesame |
| sulphites | Sulphites | sulphites |
| lupin | Lupin | lupin |
| molluscs | Molluscs | molluscs |

---

## 2. Allergy verdicts

`{list}` = the matched allergens joined as above.

| Verdict | Title (banner, large) | Detail line | Compact (History/Compare) | Screen-reader announcement |
|---|---|---|---|---|
| `contains` | **Contains {list}** | "The ingredients list {list}. Always check the package label." | "Contains {list}" | "Warning. Contains {list}." (role=alert) |
| `may_contain` | **May contain {list}** | "The label warns it may contain traces of {list}. Always check the package label." | "May contain {list}" | "May contain {list}." |
| `unknown` | **Not enough data** | "We don't have the ingredients for this product. Read the label." | "Not enough data" | "Not enough data. Read the label." |
| `none_listed` | **None of your allergens are listed** | "Based on the data we have. Always check the package label." | "None of your allergens listed" | "None of your allergens are listed. Always check the package label." |
| `no_profile` | **Set up your allergies to see a verdict** | "This product lists: {all allergens or 'no allergens'}." Button: "Set up allergies" | "No allergy profile" | same as title |

When a product both **contains** one allergen and **may contain** another, the title is the `contains` one and the detail adds: "It may also contain {list2}."

---

## 3. Manna score

| Context | Copy |
|---|---|
| Heading | "Manna score" |
| Value | "{n} / 100" — accessible: "Manna score {n} out of 100" |
| Parts line | "Nutrition {a} · Processing {b} · Additives {c}" (omit missing parts) |
| Missing | "Not enough data to score this product" |
| Some parts missing | "Scored on {k} of 3 parts. {Missing part} data is missing." |
| Link | "How is this calculated?" |
| Sheet title | "How the Manna score works" |
| Sheet body | "The Manna score blends three things: the Nutri-Score (half the weight), how processed the food is (NOVA, a fifth) and the highest additive risk (three tenths). If a part is missing, we leave it out and rescale. The weights are our own choice, not a scientific standard. Your allergy verdict always comes first." |
| Contains override note | "Your allergy verdict comes first. The score doesn't account for allergies." |

## 4. Nutrition

| Item | Copy |
|---|---|
| Nutri-Score | "Nutri-Score {L}" + label: A "best", B "good", C "middle", D "poor", E "lowest"; e.g. "Nutri-Score E, lowest". Unknown: "Nutri-Score not available" |
| NOVA | 1 "Unprocessed or minimally processed", 2 "Processed culinary ingredient", 3 "Processed", 4 "Ultra-processed". Shown as "NOVA {n} · {label}" |
| Nutrient levels | "{Nutrient}: Low / Moderate / High" — nutrients: "Fat", "Saturated fat", "Sugars", "Salt" |
| Basis | "Per 100 g" / "Per 100 ml" |
| Missing | "No nutrition data yet" |
| Detail link | "Per 100 g details" |

## 5. Additive (chemical) risk

| Level (`RiskLevel`) | Badge label | One-line meaning (shown under the badge in the sheet) |
|---|---|---|
| `extreme` | **Extremely high** | "Banned or no longer allowed as a food additive by a major regulator." |
| `high` | **High** | "Expert reviewers found some groups may eat more than the acceptable daily amount." |
| `moderate` | **Moderate** | "Experts found some risk of eating too much, or flagged it for further study." |
| `low` | **Low** | "Reviewed by food regulators, with no concern found at normal intake." |
| `unknown` | **Not assessed** | "We don't have an expert evaluation for this additive." |

| Context | Copy |
|---|---|
| Section heading | "Additives" |
| Summary | "Highest additive risk: {Level}" + "{n} additives found" (1: "1 additive found") |
| Counts (a11y + visual) | "{x} High · {y} Moderate · {z} Low" |
| None | "No additives listed" + "Additive data comes from the ingredient list on Open Food Facts." |
| Row | "{E-number} ({name})" e.g. "E250 (sodium nitrite)", + badge |
| Sheet: reason heading | "Why this level" |
| Sheet: context heading | "Context" (e.g. IARC note, shown as context, not risk) |
| Sheet: citation (extreme) | "Source: {regulator}, {document}, {date}" |
| Sheet: source link | "Read the evaluation" (opens new tab; accessible name includes "(opens in a new tab)") |
| Data date | "Additive data as of {date}" |
| Ultra-processed note | "Ultra-processed (NOVA 4). This describes processing, not additive risk." |
| Disclaimer | "This is information, not medical advice." |

## 6. Alternatives and recipe

| Context | Copy |
|---|---|
| Heading | "Better choices in this category" |
| Heading when contains | "Alternatives without your allergens" |
| Loading | "Finding better choices…" |
| None found card title | "No better match found" |
| None found body | "We couldn't find a better product in this category that fits your allergies." |
| Button | "Make a healthier version" |
| Recipe h1 | "A healthier homemade {product type}" |
| Made without | "Made without: {list}" |
| Swaps heading | "What we changed and why" |
| Ingredients / Steps | "Ingredients" / "Steps" |
| Loading | "Writing a recipe… this can take up to 20 seconds." |
| AI label | "Suggested by AI. Review before cooking." |
| Recipe disclaimer | "Check every ingredient label for your allergens. Not medical advice." |
| Offline fallback heading | "Simple swaps you can try" |
| Offline fallback note | "You're offline, so here are some simple swaps instead." |

## 7. States

| State | Heading | Body | Primary | Secondary |
|---|---|---|---|---|
| Camera prompt | "Use your camera to scan" | "Manna only uses the camera to read barcodes. Nothing is recorded." | "Turn on camera" | "Type a barcode instead" |
| Camera starting | — | "Starting camera…" | — | — |
| Scanner loading | — | "Getting the scanner ready…" | — | — |
| Viewfinder caption | — | "Point the camera at a barcode" | — | — |
| Barcode detected (SR) | — | "Barcode found: {code}. Looking it up…" | — | — |
| Permission denied | "Camera is off for Manna" | iOS: "To scan, allow camera access in Settings › Safari › Camera, or for the Home Screen app in its settings." Android: "Tap the lock icon in the address bar, then allow Camera." Other: "Allow camera access in your browser settings." | "Type a barcode instead" | "Try again" |
| No camera | "No camera found" | "You can still type the numbers under the barcode." | "Type a barcode" | — |
| Loading result | "Looking up product" (h1) | "Looking up product…" | "Cancel" | — |
| Slow | — | "Still looking… Open Food Facts is a little slow right now." | — | — |
| Not found | "We couldn't find this product" | "Barcode {code} isn't in Open Food Facts yet. Check the numbers, or add it so others can benefit." | "Scan again" | "Add it to Open Food Facts" |
| Invalid barcode | "That barcode doesn't look right" | "Barcodes have 8, 12, 13 or 14 digits. Check the numbers under the bars." | "Scan again" | — |
| Offline, not saved | "You're offline" | "This product isn't saved on this phone yet. Connect to look it up." | "Try again" | "Open History" |
| Network error | "We couldn't reach Open Food Facts" | "Check your connection and try again." | "Try again" | — |
| Server error | "Open Food Facts is having trouble" | "This usually sorts itself out. Try again in a minute." | "Try again" | — |
| Rate-limited | "Waiting politely…" | "Open Food Facts asks apps not to send too many requests at once. We'll look this up in {s} seconds." | "Cancel" | — |
| Unknown data | see verdict `unknown` | | | |
| Saved copy chip | — | "Saved copy · {date}" | — | — |
| History empty | "No scans yet" | "Products you scan appear here, and stay on this phone." | "Scan a product" | — |
| History no match | "No products match "{q}"" | — | "Clear search" | — |
| Needs connection (row) | — | "Needs connection" | — | — |
| Compare empty | "Compare up to 4 products" | "Add products from your history or scan new ones." | "Add product" | "Scan a product" |
| Compare one | "Add one more to compare" | — | "Add product" | — |
| Compare full | — | "Compare holds 4 products. Remove one to add another." | — | — |
| Compare column error | — | "Couldn't load" | "Try again" | — |
| Mixed units | — | "Mixed units: some values are per 100 ml." | — | — |
| Storage unavailable | "Settings can't be saved" | "This browser mode doesn't let Manna store settings. They'll reset when you close it." | — | — |

### Banners

| Banner | Copy | Buttons |
|---|---|---|
| Offline | "You're offline. Saved products still work." | — |
| Back online | "Back online" | — |
| Update | "A new version is ready." | "Reload" |
| Install (Android) | "Add Manna to your home screen for faster scanning." | "Install", "Not now" |
| Install (iOS) | "Add Manna to your Home Screen: tap Share, then Add to Home Screen." | "Got it" |

## 8. First run and Settings

| Context | Copy |
|---|---|
| Setup h1 | "Welcome to Manna" |
| Setup body | "Tell us what to look out for. This stays on this phone." |
| Chip group label | "Allergens" |
| Primary | "Save and start scanning" |
| Skip | "Skip for now" |
| Footnote | "You can change this any time in Settings." |
| Settings h1 | "Settings" |
| Sections | "Your allergies", "Diet", "About the data", "Install Manna", "Account", "Your data" |
| Selected count | "Selected: {n}" / "No allergies selected. You'll see the allergens each product lists, without a personal verdict." |
| Saved (SR) | "Saved" |
| Diet toggles | "Vegan", "Vegetarian" |
| Privacy | "Your allergies and history stay on this phone." (changed by ADR 0005: accounts now exist, for recipes and admins only) |
| Clear history dialog | Title "Clear all history?" · Body "This removes saved products from this phone. Your allergy settings stay." · "Clear history" / "Cancel" |
| Reset dialog | Title "Reset Manna?" · Body "This removes your allergies, history and compare list from this phone." · "Reset everything" / "Cancel" |

## 9. Buttons and labels (global)

| Control | Visible label | Accessible name (if different) |
|---|---|---|
| Tabs | "Scan", "History", "Compare", "Settings" | Compare with items: "Compare, {n} products" |
| Manual entry label | "Or type the barcode" | — |
| Manual entry placeholder | "e.g. 5000159407236" | (placeholder is a hint only, never the label) |
| Manual submit | "Look up" | — |
| Torch | icon only | "Torch" (aria-pressed) |
| Back | "‹ {Previous view}" | "Back to {Previous view}" |
| Add to compare | "Compare" (+) | "Add {product} to compare" / "Remove {product} from compare" |
| Overflow | icon only | "More actions" |
| Open on OFF | "Open on Open Food Facts" | + "(opens in a new tab)" |
| Share | "Share" | — |
| Close sheet | "Done" | — |
| Remove chip (compare) | x icon | "Remove {product} from compare" |
| Try again / Scan again / Cancel | as written | — |

## 10. Disclaimers and attribution (exact text)

| Where | Text |
|---|---|
| Under every verdict | **"Always check the package label."** |
| Result footer, Additive sheet, Settings footer | **"Not medical advice."** (full form in footer: "This is information, not medical advice.") |
| Every product view, Compare, Settings | **"Data from Open Food Facts (ODbL)"** — link to `https://world.openfoodfacts.org/`, with "ODbL" linking to `https://opendatacommons.org/licenses/odbl/1-0/` |
| Product images | "Image from Open Food Facts (CC BY-SA)" in the image's details/overflow, not over the image |
| Additive data date | "Additive data as of {date}" |
| Recipe | "Suggested by AI. Review before cooking." + "Check every ingredient label for your allergens. Not medical advice." |
| Report | "Report a problem" → OFF product page edit link |

## 11. Account and sign-in (ADR 0005, flows §9)

Tone: calm, short, no blame, never reveals whether an email has an account.

| Key | Text |
|---|---|
| `auth.register.title` | Create your account |
| `auth.register.why` | An account lets you make healthier recipes. Your allergies stay on this phone. |
| `auth.google` | Continue with Google |
| `auth.or` | or |
| `auth.email.label` | Email |
| `auth.password.label` | Password |
| `auth.password.hint` | At least 10 characters |
| `auth.password.show` | Show password |
| `auth.register.submit` | Create account |
| `auth.register.sent.title` | Check your email |
| `auth.register.sent.body` | We sent a link to {email}. Open it on this phone to finish. |
| `auth.signin.title` | Sign in |
| `auth.signin.submit` | Sign in |
| `auth.signin.forgot` | Forgot password? |
| `auth.signin.wrong` | That email and password don't match. Try again or reset your password. |
| `auth.signin.unconfirmed` | Confirm your email first. We can send the link again. |
| `auth.tooMany` | Too many tries. Wait a minute, then try again. |
| `auth.network` | We couldn't reach the sign-in service. Check your connection and try again. |
| `auth.google.failed` | Google sign-in didn't finish. Try again or use your email. |
| `auth.callback.busy` | Signing you in… |
| `auth.forgot.title` | Reset your password |
| `auth.forgot.submit` | Send reset link |
| `auth.forgot.sent` | If an account exists for {email}, we sent a link. It works once and expires soon. |
| `auth.reset.title` | Choose a new password |
| `auth.reset.submit` | Save password |
| `auth.reset.done` | Password changed. You're signed in. |
| `auth.reset.expired` | This link has expired. Request a new one. |
| `auth.password.rejected` | Choose a different password. This one is too common or has appeared in a data breach. |
| `auth.session.ended` | Your session ended. Sign in again to continue. |
| `auth.recipe.gate` | Sign in to make a recipe |
| `auth.settings.signedOut` | Sign in to make healthier recipes. |
| `auth.settings.signedIn` | Signed in as {email} |
| `auth.logout` | Log out |
| `auth.logoutAll` | Log out on all devices |
| `auth.notAvailable.title` | Not available |
| `auth.notAvailable.body` | This area is for Manna administrators. |
| `auth.delete` | Email us to delete your account |

