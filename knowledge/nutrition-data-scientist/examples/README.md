# nutrition-data-scientist examples: how each was verified

Plain ES modules (`.mjs`), no dependencies, no network. Example 01 reads Manna's recorded OFF fixtures in `tests/fixtures/off/`. Verified on 2026-12-10 with Node v22.23.5; files were copied to `/tmp/claude-0/s/945604994895/scratchpad/nutrition-data-scientist/` and run there with `OFF_FIXTURES=/home/user/Manna-App/tests/fixtures/off` (from their place in the repo the default path already points there).

## 01-allergen-verdict.mjs: PASS
OFF `allergens_tags` / `traces_tags` -> Contains / May contain / Unknown / None listed, on three real products (Nutella, Kinder Bueno, Coca-Cola) and one synthetic empty product.
```
$ node 01-allergen-verdict.mjs
ok   Nutella         profile=["nuts"]                     -> Contains ["nuts"]
ok   Nutella         profile=["milk"]                     -> May contain ["milk"]
ok   Nutella         profile=["peanuts"]                  -> None listed
ok   Kinder Bueno    profile=["gluten","sesame"]          -> Contains ["gluten"]
ok   Coca-Cola       profile=["milk","nuts","gluten"]     -> None listed
ok   Synthetic empty profile=["milk"]                     -> Unknown
note Nutella: ingredients_text mentions milk=true, allergens_tags has en:milk=false
     -> tags under-report here; UI must keep 'check the label' and never upgrade May contain to safe.
ok - 6 cases
```
Finding: in the recorded Nutella data, "skimmed milk powder" is in `ingredients_text` but `en:milk` is only in `traces_tags`. The tag-only rule therefore says "May contain" for a product that contains milk. This is a real crowd-sourced data gap; it argues for the label-check wording and possibly a secondary ingredient-text hint (a product decision for the agent, not implemented here).

## 02-manna-score.mjs: PASS
Weighted score with re-normalisation. Hand arithmetic (weights nutrition 0.5, processing 0.2, chemicals 0.3):

| Product | Parts known | Calculation | Score |
|---|---|---|---|
| Coca-Cola | e=10, NOVA 4=20, E150d moderate=60 | 0.5x10 + 0.2x20 + 0.3x60 = 5 + 4 + 18 = 27 / 1.0 | **27** |
| Ham (E250) | d=35, NOVA 4=20, E250 high=25 | 17.5 + 4 + 7.5 = 29 / 1.0 | **29** |
| Nutella | e=10, no NOVA, no additives + ingredients present = low=100 | (5 + 30) / (0.5 + 0.3) = 35 / 0.8 = 43.75 | **44** |
| Kinder Bueno | e=10, NOVA 4=20, additives all unassessed = unknown (dropped) | (5 + 4) / (0.5 + 0.2) = 9 / 0.7 = 12.857 | **13** |
| Only a grade | b=80 only | 1 part < 2 | **Not enough data** |

```
$ node 02-manna-score.mjs
ok   Coca-Cola     parts={"nutrition":10,"processing":20,"chemicals":60}    chem=moderate -> 27.000 / weight 1.0 -> 27
ok   Ham (E250)    parts={"nutrition":35,"processing":20,"chemicals":25}    chem=high     -> 29.000 / weight 1.0 -> 29
ok   Nutella       parts={"nutrition":10,"chemicals":100}                   chem=low      -> 43.750 / weight 0.8 -> 44
ok   Kinder Bueno  parts={"nutrition":10,"processing":20}                   chem=unknown  -> 12.857 / weight 0.7 -> 13
ok   Only a grade  parts={"nutrition":80}                                   chem=unknown  -> Not enough data
ok - 5 products match the hand calculation
```
Things the numbers show: Nutella scores higher than Coca-Cola mainly because its NOVA group is missing and it has no listed additives; re-normalisation rewards missing data unless the UI shows which parts were used. Kinder Bueno's "unknown" chemicals part is dropped, not scored as 100.

## 03-risk-entry-e171.json + 03-validate-risk-entry.mjs: PASS
A cited "Extremely high" override for E171, with every citation field taken from the pages read on 2026-12-10 (EUR-Lex Reg. (EU) 2022/63 and EFSA's 6 May 2021 news / EFSA Journal 2021;19(5):6585). The validator checks level, required citation fields, ISO date, https primary-source host, and banned health-claim words, and runs a negative control.
```
$ node 03-validate-risk-entry.mjs
ok   en:e171: European Commission | 2022-01-14 | https://eur-lex.europa.eu/eli/reg/2022/63/oj/eng
negative control -> 2 errors: citation.date missing; citation.url host en.wikipedia.org is not a primary source
ok - entry valid, negative control rejected
```
The JSON shape is a superset of `src/data/chemical-overrides.json` entries (`level`, `reason`, `citation{regulator,document,date,url}`), adding `checked`, `quote`, `transition`, `scientificBasis` and `scope`.
