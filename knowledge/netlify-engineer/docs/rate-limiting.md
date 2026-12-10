# Netlify rate limiting
Source: https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/
Source: https://docs.netlify.com/build/functions/api/  (Config `rateLimit` property)
Retrieved: 2026-12-10

## Facts
- Basic (code-based) rate limiting is on **all plans**; UI-based rulesets and per-domain
  aggregation need **Enterprise with High-Performance Edge**.
- Over the limit: **block with HTTP 429** (`action: "rate_limit"`, default) or **rewrite** to a
  path (`action: "rewrite"`, `to: "/custom_rate_limit.html"`).
- Applied **after** DDoS protection, firewall traffic rules and WAF; only requests passing those are counted.
- **Enforcement is not immediate:** counting happens off the request path, so after a client
  crosses the threshold it "can take up to 10 seconds" before blocking starts.
- Aggregation: `["ip", "domain"]` = per domain + client IP (all plans, default window 60 s);
  `["domain"]` = shared across all clients (Enterprise HP Edge only).
- `windowSize` is in seconds, **maximum 180** (from the doc's code comment). `windowLimit` = max requests per window.
- Code-based rules for functions live in the function's `config.rateLimit`, and the function
  **must also define `config.path`**. "Rate limits for functions cannot be defined in the
  `netlify.toml` configuration file."
- Redirect rules in `netlify.toml` can carry `[redirects.rate_limit]` (`window_limit`,
  `window_size`, `aggregate_by`, `action`, `to`), e.g. to rate-limit a proxied external API or
  the whole site. **Not** possible in a `_redirects` file.
- Code-based rules take precedence over UI rules.
- Validation happens at the end of each deploy (post-processing); valid rules are listed in the
  deploy log. **An invalid rule does not fail the deploy**, and a syntax error may produce no
  message at all, so always check the deploy log after changing a rule.

## Example (from the doc, serverless function)
```ts
export const config: Config = {
  path: "/",
  rateLimit: { windowLimit: 100, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
```

## Manna application (opinion)
- Planned limits (docs/05 §6): chat 20/min, jobs 3/min, approve 5/min, `/api/recipe` 10/min per IP
  (`recipe.mts` has `windowLimit: 10, windowSize: 60`). All fit the 180 s window.
- **Login lockout "5 tries per 15 min" cannot be expressed** with `rateLimit` (max 180 s window,
  ~10 s enforcement lag). Use `rateLimit` as a coarse first layer (e.g. 5 per 60 s) and a Blobs
  failure counter with CAS for the 15-minute lockout (see `../examples/blobs-atomic-counter.mts`).
- Rate limits cap request **counts**, not spend: keep the per-day Claude spend ceiling in Blobs too.
- After any deploy that adds or changes `rateLimit`, confirm it in the deploy log's post-processing section.
