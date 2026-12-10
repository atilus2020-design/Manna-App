# Claude API errors, retries and rate limits
Source: https://platform.claude.com/docs/en/api/errors
Source: https://platform.claude.com/docs/en/api/rate-limits
Retrieved: 2026-12-10

## HTTP errors (type → meaning)
| Status | `error.type` | Notes |
|---|---|---|
| 400 | `invalid_request_error` | Bad format/content. Also returned when a spend limit **you set** is reached. |
| 401 | `authentication_error` | Bad/expired key. A 401 starting `CORS requests are not allowed for this Organization` means a browser `Origin` header was sent; fix by calling from a back end (Manna always does). |
| 402 | `billing_error` | |
| 403 | `permission_error` | |
| 404 | `not_found_error` | |
| 409 | `conflict_error` | |
| 413 | `request_too_large` | Messages API max request size **128 MB** (Batch 256 MB, Files 500 MB). |
| 429 | `rate_limit_error` | Rate limit, tier spend cap, or ramp limit. Spend-cap 429 has `error.details.error_code: "enforced_spend_limit_reached"` and **no `retry-after`**; it keeps failing. |
| 500 | `api_error` | Don't retry if `x-should-retry: false`. |
| 504 | `timeout_error` | Use streaming for long requests. |
| 529 | `overloaded_error` | High traffic across users. |
- Error body: `{"type":"error","error":{"type":"...","message":"..."},"request_id":"req_..."}`. Some errors add `error.details.error_code`; handle unknown codes by `type`/status.
- Mid-stream errors arrive as SSE `error` events after a 200 (see claude-streaming.md).

## SDK retries
- Default **2 retries** (3 attempts). `maxRetries` on the TS client; `0` disables.
- Retries when `x-should-retry` says so; otherwise on connection errors, timeouts, 408, 409, 429, ≥500.
- Waits `retry-after` if present, else exponential backoff 0.5–8 s.
- **Errors inside a stream are not retried.**
- TS SDK: catch typed classes (`Anthropic.RateLimitError`, `Anthropic.APIError` with `.status`) instead of matching messages.

## Rate limits
- Per organization, by usage tier; measured as RPM, ITPM (input tokens/min) and OTPM per model class. Token-bucket replenishment, so short bursts can trip limits (60 RPM may be enforced as 1/s).
- ITPM counts only **uncached** input tokens by default (cache-aware), so prompt caching raises effective throughput.
- Response headers: `retry-after`, `anthropic-ratelimit-requests-{limit,remaining,reset}`, `anthropic-ratelimit-tokens-*`, `anthropic-ratelimit-input-tokens-*`, `anthropic-ratelimit-output-tokens-*` (reset times in RFC 3339).
- A sharp ramp in usage can 429 even under limits ("ramp limits").

## Long requests
Avoid large `max_tokens` without streaming; idle connections may be dropped. The SDK rejects non-streaming requests expected to exceed 10 minutes.

## Manna notes
- In functions, map upstream errors to short codes for the browser; never forward raw messages, headers or keys (recipe.mts already does this: `recipe_refused`, `recipe_unavailable`, ...).
- Netlify `config.rateLimit` on chat/approve is our own abuse limit; it is separate from Anthropic's org limits. Per-job token and spend caps still apply in agent-job.
