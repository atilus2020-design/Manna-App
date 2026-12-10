# Data flow: barcode → verdict

> Worked example of a data-flow description, written from the code as of 2026-12-10. Module names and function names are the real ones in `src/`. Diagram as Mermaid text, per the architect's working rules.

## Module boundaries on this path

| Layer | Module | Responsibility | I/O it may do |
|---|---|---|---|
| UI (`src/features`) | `scan/ScanView.tsx` | Camera view, manual entry; on a code, `navigate(productPath(normalizeBarcode(code)))` | DOM, camera via `lib/scanner` |
| | `result/ResultView.tsx` + `result/useProduct.ts` | Loading / slow / rate-limited / retry states; renders verdict and cards; `addHistory(product)` | none directly |
| | `result/Sections.tsx` | ScoreCard, NutritionCard, AdditiveList using pure scoring functions | none |
| | `risk/table.ts` | Lazy `import("../../data/chemical-risk.json")` (about 80 KB kept out of the main bundle) | dynamic import |
| Logic (`src/lib`) | `scanner.ts` | Native `BarcodeDetector` if it supports EAN-13, else lazy `barcode-detector/ponyfill` + self-hosted `zxing_reader.wasm`; checksum validation; 3 s debounce | camera, `.wasm` fetch |
| | `router.ts` | History-API router; `/product/:code` | `history` |
| | `off-client.ts` | `getProduct(code)`: normalize, validate, dedupe, cache lookup, rate limit, fetch OFF v3, sanitize | `fetch` to OFF (the only one on this path) |
| | `cache.ts` | IndexedDB: product fresh 7 days then stale-while-revalidate; not-found 24 h; 3 s dedupe | IndexedDB |
| | `rate-limiter.ts` | Token buckets: product 10/min burst 3; search 6/min burst 2; "waiting" signal for the UI | timers |
| | `scoring.ts` | Pure: `allergyVerdict`, `additiveFindings`, `maxRisk`, `mannaScore`, `nutrientRows` | none |
| | `allergens.ts`, `copy.ts`, `attribution.ts` | Static data and strings | none |
| | `store.ts` | Profile, history, compare tray in localStorage (memory fallback) | localStorage |
| Server | none | This path uses no Netlify Function. | n/a |

Boundary rules this path follows (checked with grep, see the end):
- `src/lib` never imports from `src/features` or `src/components`.
- Only `off-client.ts` calls OFF. The only other `fetch(` in `src/` is `features/alternatives/recipe-api.ts` → `/api/recipe`, which is off this path.
- `scoring.ts` is pure (no I/O, no DOM), so the verdict is unit-testable without mocks.
- Two `lib` modules hold Preact hooks (`router.ts`, `store.ts`). That is a small leak of UI into `lib`. It is acceptable while it is limited to hooks, but no rendering code belongs there.

## Sequence

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant SV as features/scan/ScanView
  participant SC as lib/scanner
  participant R as lib/router
  participant RV as features/result/ResultView + useProduct
  participant OC as lib/off-client.getProduct
  participant C as lib/cache (IndexedDB)
  participant RL as lib/rate-limiter
  participant OFF as Open Food Facts v3 API
  participant RT as features/risk/table (lazy JSON)
  participant S as lib/scoring (pure)
  participant ST as lib/store (localStorage)

  U->>SV: point camera / type code
  SV->>SC: startScanner(video, onCode) (lazy import)
  SC-->>SV: onCode(code) after checksum + 3 s debounce
  SV->>R: navigate(productPath(normalizeBarcode(code)))
  R->>RV: route /product/:code
  RV->>OC: getProduct(code)
  OC->>OC: normalize + isValidBarcode, dedupe 3 s
  OC->>C: getCachedProduct(code)
  alt fresh or stale hit
    C-->>OC: product (stale → revalidate in background)
  else not-found cached (24 h)
    C-->>OC: not_found
  else miss
    OC->>RL: productLimiter.acquire() (may queue; UI shows "Waiting…")
    OC->>OFF: GET /api/v3/product/{code}?fields=…
    OFF-->>OC: 200 found / 404 not found / 429 / 5xx
    OC->>OC: retry 429/5xx/network up to 3 tries with backoff; sanitizeProduct()
    OC->>C: putProduct / putNotFound
  end
  OC-->>RV: ProductResult (found, not_found or error)
  RV->>ST: addHistory(product)
  RV->>RT: useRiskTable()
  RV->>S: allergyVerdict(product, store.profile)
  RV->>S: mannaScore / additiveFindings / maxRisk (with risk table)
  S-->>RV: verdict + score + findings
  RV-->>U: verdict, cards, disclaimer + OFF attribution
```

## Contracts at the seams
- `getProduct(code): Promise<ProductResult>` never throws. `ProductResult` is `found {product, fetchedAt, fromCache}` | `not_found {code, fetchedAt, fromCache}` | `error {code, reason: network | rate_limited | server | invalid_barcode, message}` (`src/types.ts`).
- `allergyVerdict(product, profile): AllergyVerdict` is `contains` | `may_contain` | `unknown` | `none_listed` | `no_profile`. Missing data gives `unknown`, never a reassuring answer (matches the "never say safe" rule in `copy.ts`).
- Product text entering the UI goes through `sanitizeProduct` first; images are only accepted from OFF hosts (`isOffImageUrl`).

## What would change this flow (and needs an ADR)
- OFF CORS failing in real browsers → an OFF proxy function moves the `OFF` participant behind `/api/*` (supersedes ADR 0001).
- Moving scoring server-side, or adding accounts/sync → breaks "user data stays on the device".

---
### How this was checked (2026-12-10)
```sh
grep -nE 'from "\.\./(features|components)' src/lib/*.ts      # → no output
grep -ln 'from "preact' src/lib/*.ts                           # → src/lib/router.ts, src/lib/store.ts
grep -rn 'fetch(' --include=*.ts --include=*.tsx src | grep -v off-client.ts | grep -v doFetch
#   → ./features/alternatives/recipe-api.ts:43: const res = await fetch("/api/recipe", {
```
Call names and order were read from `features/scan/ScanView.tsx` (onCode → navigate), `features/result/ResultView.tsx` (useProduct, useRiskTable, addHistory, allergyVerdict), `lib/off-client.ts` (`getProduct` → `lookup` → `fetchProduct` → `getWithRetry`), `lib/cache.ts` constants, and `lib/rate-limiter.ts` constants.
