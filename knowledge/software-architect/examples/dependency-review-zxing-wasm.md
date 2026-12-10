# Dependency review: zxing-wasm (applied checklist)

Source: https://registry.npmjs.org/zxing-wasm
Source: https://www.npmjs.com/package/zxing-wasm
Source: https://github.com/Sec-ant/zxing-wasm
Retrieved: 2026-12-10

Dependency under review: `zxing-wasm` `^3.1.8` in package.json (installed 3.1.8). It is also
pulled in transitively by `barcode-detector@3.2.5`, which pins `zxing-wasm` to exactly 3.1.8
(`npm ls` shows it "deduped", so there is a single copy).

Facts are marked **[F]** with where they came from. Opinions and recommendations are marked **[O]**.

## 1. Why we need it (role in Manna)

- [F, repo code] `src/lib/scanner.ts` uses the native `BarcodeDetector` when it reports `ean_13`
  support. Otherwise `loadWasmDetector` lazy-imports `barcode-detector/ponyfill` and
  `zxing-wasm/reader/zxing_reader.wasm?url`. This is the iOS / no-native-API path.
- [O] Nothing else fills this role without a server. A server-side decoder would break
  ADR-0001's "no servers except Functions for Claude/GitHub" and the offline goal.
  The dependency is justified.

## 2. License

- [F, npm registry] MIT. barcode-detector 3.2.5 is MIT too (local package.json).
- [O] Compatible with Manna. No attribution work is needed beyond keeping the license text in
  node_modules.

## 3. Maintenance and bus factor

- [F, npm registry] The package was created 2023-10-23 and has a single npm maintainer (`sec-ant`).
  Latest is 3.1.8, published 2026-11-24. Releases 3.1.3 (Aug 14, 2026) through 3.1.8 came out
  about once a month.
- [F, GitHub repo page] 309 stars, 27 forks, 537 commits, 48 releases, "Used by" about 6K.
  Renovate bot keeps dependencies up to date. ZXing-C++ is a git submodule at v3.2.0, updated Nov 24, 2026.
- [F] Weekly npm downloads: **not recorded**. api.npmjs.org was blocked by the session proxy
  (HTTP 403), so no number is given here.
- [O] Active, but with a single maintainer, so the bus factor is low. The mitigation: the API surface we use is tiny
  (`prepareZXingModule` + the ponyfill `BarcodeDetector`), and the upstream engine (ZXing-C++)
  is independent. If the package were abandoned, we could pin it or vendor the .wasm.

## 4. Size and performance cost

- [F, local file] `zxing_reader.wasm` is 946,307 bytes (412,435 bytes gzipped). The built
  `dist/assets/zxing_reader-DphUacma.wasm` has the same size. The npm tarball unpacks to 3,485,835 bytes
  across 68 files, but we only ship the reader wasm and the ponyfill JS chunk.
- [F, repo code] It is lazy-loaded only on the fallback path. `fireImmediately: true` compiles it in
  parallel with the camera permission prompt.
- [F, vite.config.ts] Same-origin `.wasm` is cached CacheFirst in `decoder-wasm` (2 entries), so
  the download happens once per version.
- [O] About 400 KB gzipped is acceptable for an on-demand fallback. Keep it out of the main bundle and
  out of the precache, as it is today.

## 5. Network and supply-chain behaviour at runtime

- [F, repo README and built chunk] By default the library fetches the .wasm from the jsDelivr CDN.
  The built `dist/assets/ponyfill-*.js` still contains the string
  `jsdelivr.net/npm/zxing-wasm@3.1.8/dist/...`. The README recommends
  `prepareZXingModule({ overrides: { locateFile } })` to self-host.
- [F, repo code] `loadWasmDetector` overrides `locateFile` so that any `*.wasm` resolves to the
  Vite-emitted same-origin URL.
- [F, netlify.toml] CSP `connect-src` has no jsDelivr host, and `script-src` includes
  `'wasm-unsafe-eval'`, which WebAssembly compilation needs.
- [O] This is the correct setup. The CSP acts as a backstop: if the override ever regressed, the CDN fetch
  would be blocked and the scanner would report "unsupported" instead of silently loading
  third-party code. **Recommendation:** add a unit test asserting that `locateFile` never returns a
  cross-origin URL (outside this review's scope, because tests/ was not edited).

## 6. Security posture

- [F, command] `npm audit --omit=dev` reported 0 vulnerabilities (60 prod deps) on 2026-12-10.
- [F, npm registry] One runtime dependency, `@types/emscripten ^1.41.6`, which is also a peer
  dependency (`>=1.39.6`). It contains types only, with no runtime code.
- [O] Low risk. The wasm runs sandboxed. The input is camera frames, and the output is a decoded
  string that Manna re-validates (`normalizeBarcode` / `isValidBarcode` in src/lib/off-client.ts) before any OFF call.

## 7. API stability and upgrade policy

- [F, repo releases] v3.0.2 contained breaking API changes, for example format names `EAN-13` → `EAN13`.
- [F, package.json] The range is `^3.1.8`, so only minor and patch updates are accepted. barcode-detector pins
  the exact zxing-wasm version it was built with.
- [O] Upgrade zxing-wasm only together with barcode-detector, so that `npm ls` stays deduped
  (otherwise two copies of the wasm ship). Treat any major version as a manual review: check the format
  names in `SCAN_FORMATS` and re-test the iOS path.

## 8. Alternatives considered

- [O] Native `BarcodeDetector` only: not available on iOS Safari, so it is not sufficient alone.
- [O] Other JS decoders (e.g. pure-JS ZXing ports) are slower and less maintained than a wasm build of
  ZXing-C++. No change is recommended.

## Verdict

**Keep.** [O] The dependency is justified and permissively licensed, with no known vulnerabilities. It is
self-hosted with CSP enforcement and lazy-loaded with a runtime cache. Watch items:
the single maintainer, keeping the barcode-detector and zxing-wasm versions in lockstep, and a test
for the `locateFile` override.

## How the facts were checked

| Check | Command / source | Result (trimmed) |
|---|---|---|
| Installed tree | `npm ls zxing-wasm barcode-detector` | `barcode-detector@3.2.5` → `zxing-wasm@3.1.8 deduped`; `zxing-wasm@3.1.8` |
| Built wasm size | `ls -la dist/assets/*.wasm` | `946307 ... zxing_reader-DphUacma.wasm` |
| CDN default in bundle | `grep -o "jsdelivr[^\"']*" dist/assets/*.js` | `ponyfill-D2pS7SjQ.js: jsdelivr.net/npm/zxing-wasm@3.1.8/dist/...` |
| Self-host override | `grep -n -A12 loadWasmDetector src/lib/scanner.ts` | `locateFile: (path, prefix) => (path.endsWith(".wasm") ? wasmUrl : prefix + path)` |
| CSP | `grep -n wasm netlify.toml` | `script-src 'self' 'wasm-unsafe-eval'`; no jsdelivr in connect-src |
| Vulnerabilities | `npm audit --omit=dev` | `found 0 vulnerabilities` |
| Registry metadata | registry.npmjs.org/zxing-wasm (JSON) | license MIT, latest 3.1.8 (2026-11-24), maintainer sec-ant |
| Repo stats | github.com/Sec-ant/zxing-wasm (FireCrawl) | 309 stars, 27 forks, 48 releases, Used by 6K |
| Weekly downloads | api.npmjs.org | **failed: proxy 403, not recorded** |
