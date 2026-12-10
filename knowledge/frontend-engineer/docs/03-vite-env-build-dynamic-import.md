# Vite: env variables, production build, dynamic import and code splitting
Source: https://vite.dev/guide/env-and-mode
Source: https://vite.dev/guide/build
Source: https://vite.dev/guide/features
Retrieved: 2026-12-10 (via FireCrawl scrape). Manna runs **Vite 8.4.2** (the pages describe the current major, which bundles with Rolldown and transpiles with Oxc).

## Env variables and modes
- Built-ins on `import.meta.env`: `MODE`, `BASE_URL`, `PROD`, `DEV` (always `!PROD`), `SSR`. They are **statically replaced at build**, so `if (import.meta.env.DEV) {...}` is tree-shaken from production.
- Only variables prefixed **`VITE_`** reach client code. Others are `undefined` in the browser (`envPrefix` changes the prefix).
- **"`VITE_*` variables should not contain sensitive information such as API keys"**: they are bundled into the JS. Secrets belong in serverless functions.
- Values are always **strings** (`VITE_X=123` gives `"123"`). Convert booleans and numbers yourself.
- Files: `.env`, `.env.local`, `.env.[mode]`, `.env.[mode].local` (`*.local` are git-ignored). Mode-specific files beat generic ones. Variables already in the shell beat all files. Files load at start-up, so restart after editing.
- `vite` dev = `development` mode; `vite build` = `production` mode; `--mode staging` loads `.env.staging`. `NODE_ENV` and mode are separate concepts (see the tables on the page).
- Typing: augment `interface ImportMetaEnv { readonly VITE_X: string }` in `vite-env.d.ts`, **with no `import` statements** in that file (an import breaks the augmentation).
- HTML can use `%VITE_X%`. Unknown keys are left as-is, not replaced with `undefined`.

## Build
- `vite build` uses `<root>/index.html` as the entry and outputs a static bundle.
- Default browser targets for this major: **Chrome >= 111, Edge >= 111, Firefox >= 114, Safari >= 16.4** (Baseline Widely Available). Vite does syntax transforms only, **no polyfills**.
- `base` (or `--base`) rewrites asset URLs. For runtime URL building use `import.meta.env.BASE_URL`, written exactly like that (bracket access isn't replaced).
- Advanced bundler options go under `build.rolldownOptions`. Chunking is configured via `build.rolldownOptions.output.codeSplitting`.
- **Load errors:** when a dynamic import fails, Vite fires `vite:preloadError` on `window` (`event.payload` = the error; `preventDefault()` suppresses the throw). A typical cause: a new deploy deleted old hashed chunks. Reload the page in the handler, and serve the HTML with `Cache-Control: no-cache`.

## Dynamic import and code splitting (features page)
- `import('./x.js')` creates a separate chunk. Vite rewrites the call to **preload that chunk's shared dependencies in parallel** ("Async Chunk Loading Optimization"), avoiding extra round-trips.
- CSS used by an async chunk is split into its own file and loaded **before** the chunk runs (no flash of unstyled content).
- `<link rel="modulepreload">` is generated for entry chunks and their direct imports.
- Variable dynamic imports are allowed only if they start with `./`, `../` or `#`, end with a file extension, and have a filename pattern when in the same directory, e.g. ``import(`./locales/${lang}.js`)``. Variables only cover one directory level; use `import.meta.glob` for more.
- `import.meta.glob('./dir/*.js')` returns lazy loaders (`() => import(...)`). Pass `{ eager: true }` to import them all up front.

## TypeScript in Vite
- Vite **only transpiles** `.ts`/`.tsx` (Oxc) and **does not type-check**. Run `tsc --noEmit` separately; Manna's `npm run build` does `tsc --noEmit && vite build`.
- Use `import type { T }` / `export type` for type-only imports.

## CSP notes (features page)
- With `html.cspNonce`, Vite adds a nonce to script, style and modulepreload tags. The value must be **unique per request**.
- Vite inlines small assets as `data:` URIs. Either allow `data:` for `img-src`/`font-src`, or set `build.assetsInlineLimit: 0`. **Never allow `data:` in `script-src`.**

## How Manna applies this
- `src/app.tsx` lazy-loads the compare view and the recipe view with `import()`. `src/lib/scanner.ts` lazy-loads the `barcode-detector` ponyfill and its WASM. This keeps the initial bundle under the PWA expert's budget (100 KB gzipped initial JS). New heavy routes should follow the same pattern.
- No `VITE_*` variable may hold a key. Claude and GitHub tokens live only in Netlify Functions env (docs/04). The `check:secrets` script greps `dist/` for key prefixes.
- Suggestion (not in `src/` yet): add a `vite:preloadError` handler that reloads once, so a user on an old shell recovers if a lazy chunk from the previous deploy is gone.
