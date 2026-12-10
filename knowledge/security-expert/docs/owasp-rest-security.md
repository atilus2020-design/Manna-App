# OWASP REST Security Cheat Sheet (rate limits, validation, headers for Functions)
Source: https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html
Retrieved: 2026-12-10

## Facts that apply to Manna's Netlify Functions
- **HTTPS only** for REST endpoints.
- **Access control at each endpoint** of a non-public service (don't rely on a gateway alone).
- **API keys / abuse**: public services without access control "run the risk of being farmed
  leading to excessive bills"; return **`429 Too Many Requests`** when calls come too fast;
  don't rely only on API keys for high-value resources.
- **Restrict HTTP methods**: allow-list methods; reject others with **`405 Method Not Allowed`**;
  check the caller may use that method on that resource.
- **Out-of-order execution** (new section): enforce workflow state on the server for every
  request; model workflows as state machines; bind tokens/IDs to a workflow stage; reject invalid
  transitions. Test: "Can endpoints be invoked out of sequence?" Directly relevant to
  propose → approve → commit (approve must check the proposal state atomically).
- **Input validation**: validate length/range/format/type; strong types; constrain strings with
  regexes; reject unexpected content; set a request size limit and reject with **`413`**;
  log validation failures (hundreds per second = attack); use secure parsers.
- **Content types**: for requests with a body require a supported `Content-Type`, else **`415`**;
  `406` is only for response negotiation. Never copy `Accept` into `Content-Type`. Send the
  correct `Content-Type` (e.g. `application/json`).
- **Management endpoints**: avoid internet exposure; if unavoidable, strong auth (e.g. MFA).
  (The Agent Console is such an endpoint; Manna compensates with the password gate, rate limits
  and optional Netlify site protection.)
- **Error handling**: generic messages; no stack traces or internals to the client.
- **Audit logs**: before and after security events; log token validation errors; sanitise log
  data against log injection.
- **Security headers for API responses consumed by browsers**: `Cache-Control: no-store`
  (note: the Cache API / service worker does not honour HTTP caching headers),
  `Content-Security-Policy: frame-ancestors 'none'`, correct `Content-Type`,
  `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`
  (legacy). If responses might be HTML: `Content-Security-Policy: default-src 'none'`,
  restrictive `Permissions-Policy`, `Referrer-Policy: no-referrer`.
- **CORS**: disable if cross-origin calls are not expected; be specific otherwise.
- **No secrets in URLs** (they end up in logs). Use body or headers.

## Review checklist derived from it (opinion)
- [ ] `config.method` set on every function; handler still returns 405 for anything else.
- [ ] `config.rateLimit` on every function that calls Claude or GitHub (429 comes from Netlify).
- [ ] Body read with a byte cap → 413; `Content-Type: application/json` required → 415.
- [ ] Errors are `{error: "<code>"}` only; no upstream error text echoed.
- [ ] Function responses set `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`
      themselves (Netlify `[[headers]]` don't reach function responses).
- [ ] No `Access-Control-Allow-Origin` header on console APIs.
- [ ] State changes check `Origin` (CSRF) and the workflow state (out-of-order execution).
- Manna's `netlify/functions/_lib/http.mts` (`readJsonBody`, `jsonError`, `isSameOrigin`) and
  `recipe.mts` already follow most of these; reuse them for console functions.
