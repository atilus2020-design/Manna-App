# software-architect examples: how each was verified

These are design documents, not executable code. Each was checked against the repo and the official
sources as described below (all on 2026-12-10, in /home/user/Manna-App, nothing modified in src/ or tests/).

| File | What it is | How it was verified | Result |
|---|---|---|---|
| adr-0001-off-in-browser-secrets-in-functions.md | Nygard-format ADR: Open Food Facts called from the browser; Claude and GitHub only from Netlify Functions | Claims cross-checked against `netlify.toml` (CSP `connect-src` lists only self + OFF hosts), `src/lib/off-client.ts` (token buckets), `netlify/functions/recipe.mts` (server-side OFF exception), and the Netlify docs notes in ../docs. The ADR has its own "How the facts were checked" section. | PASS (all claims match the code) |
| data-flow-barcode-to-verdict.md | Barcode → verdict sequence and module boundaries matching src/lib | `grep -rn "from \"../features\|from \"../components" src/lib` → no output (lib does not import features/components); `grep -rn "fetch(" src` → only off-client and `features/alternatives/recipe-api.ts:43` (/api/recipe); `grep -n isOffImageUrl src/lib/off-client.ts` → used in `sanitizeProduct` (line 99); the `ProductResult` shape was checked against `src/types.ts`. | PASS |
| dependency-review-zxing-wasm.md | Dependency-review checklist applied to zxing-wasm | `npm ls zxing-wasm barcode-detector` → `barcode-detector@3.2.5 └ zxing-wasm@3.1.8 deduped`; `ls -la dist/assets/*.wasm` → `946307 zxing_reader-DphUacma.wasm`; `npm audit --omit=dev` → `found 0 vulnerabilities`; `grep -n -A12 loadWasmDetector src/lib/scanner.ts` → `locateFile` override present; registry JSON and GitHub repo page read for metadata. The full table is in the file. | PASS, with one gap: weekly downloads were not fetched (api.npmjs.org returned 403 through the proxy) and are not stated |
