# OWASP Content Security Policy Cheat Sheet
Source: https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html
Retrieved: 2026-12-10

## Key facts
- CSP is **defence in depth**, a second layer; it does not replace output encoding / XSS prevention.
- It restricts: inline scripts, remote scripts, `eval`-style string-to-code, form submission
  targets (`form-action`), plugins (`object-src`), and framing (`frame-ancestors`).
- **Delivery**:
  1. `Content-Security-Policy` response header: preferred, full feature set, send on **all** responses (not only index).
  2. `Content-Security-Policy-Report-Only`: not enforced, reports violations; can run alongside an enforced policy (strict report-only + looser enforced).
  3. `<meta http-equiv>`: no `frame-ancestors`, no `sandbox`, no reporting.
  - Do **not** use `X-Content-Security-Policy` or `X-WebKit-CSP`.
- **Strict CSP** (nonce- or hash-based, optionally `'strict-dynamic'`) is current leading
  practice over allow-lists ("CSP Is Dead, Long Live CSP!"). Nonces need per-response HTML
  templating; never a middleware that adds nonces to every `<script>`. Hashes break on any
  whitespace change.
- Sample strict policies:
  `script-src 'nonce-{RANDOM}' 'strict-dynamic'; object-src 'none'; base-uri 'none';`
  `script-src 'sha256-{HASH}' 'strict-dynamic'; object-src 'none'; base-uri 'none';`
- Basic non-strict policy (all same-origin, no inline, no external framing/forms):
  `default-src 'self'; frame-ancestors 'self'; form-action 'self';`
  Tighter: `default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; style-src 'self'; frame-ancestors 'self'; form-action 'self';`
- Directive notes:
  - `default-src` is the fallback for unspecified fetch directives; specified directives do not inherit from it.
  - `frame-ancestors` does **not** fall back to `default-src`, is ignored in `<meta>`, and makes `X-Frame-Options` obsolete.
  - `prefetch-src` and `plugin-types` are removed from the spec; don't rely on them. Use `object-src 'none'`.
  - `report-to` (with the `Reporting-Endpoints` header) is current; `report-uri` is deprecated; send both for compatibility.
  - `upgrade-insecure-requests` for HTTP→HTTPS migrations.
  - `'unsafe-inline'` / `'unsafe-eval'` weaken the policy.
- Inline event handlers (`onclick=`) are blocked under CSP; refactor to `addEventListener`.

## Manna application (opinion; verify in review)
- Manna's static Vite build has no inline scripts, so the `script-src 'self'` allow-list form is
  workable; a hash-based strict policy is possible later because the HTML is static.
- Current `netlify.toml` (`/*`): `script-src 'self' 'wasm-unsafe-eval'` (needed for the zxing
  WASM barcode decoder), `style-src 'self' 'unsafe-inline'` (review whether still needed),
  `connect-src` limited to self + Open Food Facts hosts, `object-src 'none'`, `base-uri 'self'`,
  `form-action 'self'`, `frame-ancestors 'none'`. `connect-src` is the control that blocks an
  approved-but-malicious `fetch("https://evil…")` at runtime (threat model T4).
- Netlify gotcha (netlify-engineer docs): `[[headers]]` rules do **not** apply to responses from
  Functions. Every function (especially `/api/console/*`) must set its own `Cache-Control: no-store`,
  `X-Content-Type-Options: nosniff`, `Content-Type`, and `frame-ancestors 'none'` if it returns HTML.
- Consider a `Content-Security-Policy-Report-Only` strict policy before tightening the enforced one.
