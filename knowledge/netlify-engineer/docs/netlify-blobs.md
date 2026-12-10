# Netlify Blobs
Source: https://docs.netlify.com/build/data-and-storage/netlify-blobs/
Retrieved: 2026-12-10

## Model
- Key/value store per site, "optimized for frequent reads and infrequent writes". Namespaces are
  **stores**. Encrypted at rest and in transit. Accessible from Functions, Edge Functions, Build
  Plugins (plugins can write only to deploy-specific stores), and the CLI.
- **Last write wins**; the docs' troubleshooting section says Blobs has no concurrency control
  mechanism and suggests building locking in the app. In practice the API's **conditional writes**
  (`onlyIfNew`, `onlyIfMatch`) give compare-and-swap; see `../examples/blobs-atomic-counter.mts`.
- In Functions, `siteID`, `deployID`, `token` are set automatically.

## Stores
- `getStore(name | { name, consistency, region, siteID, token })`: **site-wide**, persists
  across deploys, shared by all deploy contexts (Deploy Previews read/write the same data!).
  Region defaults to `us-east-2` unless passed (not taken from the functions region).
- `getDeployStore(name | {…})`: **deploy-specific**; follows rollbacks and is deleted with the deploy;
  region set automatically. Build plugins and file-based uploads must use these, so a failed deploy
  cannot overwrite production data.

## Methods
- `set(key, value: string|ArrayBuffer|Blob, { metadata, onlyIfMatch, onlyIfNew })` →
  `{ modified: boolean, etag?: string }`. `onlyIfMatch`: succeed only if the entry exists with
  that ETag. `onlyIfNew`: succeed only if the key does not exist. On a failed condition,
  `modified` is false (no throw).
- `setJSON(key, value, same options)` → same result.
- `get(key, { consistency, type })`: `type` = `text` (default) | `json` | `arrayBuffer` | `blob` | `stream`;
  resolves `null` if missing.
- `getWithMetadata(key, { consistency, etag, type })` → `{ data, etag, metadata }` or `null`;
  passing a cached `etag` returns `data: null` if unchanged. (In @netlify/blobs 11.1.12 types,
  `etag` is `string | undefined`; handle the undefined case.)
- `getMetadata(key, …)` → `{ metadata, etag }` or `null` (no body download).
- `list()` (hierarchy, pagination), `listStores()`, `delete(key)`, `deleteAll()`.

## Consistency
- Default **eventual**: single region + edge cache; new blobs visible immediately, **updates and
  deletes propagate within 60 seconds**.
- **Strong**: `getStore({ name, consistency: "strong" })` for the whole store, or
  `get(key, { consistency: "strong" })` per read. Slower reads. Netlify CLI always uses strong.
- Use strong for anything read right after a write: job state, proposals, counters, lockouts.

## Limits and rules
- Store names: no `/`, no `:`, ≤ 64 bytes. Keys: non-empty, any Unicode, must not start with `/`,
  ≤ **600 bytes**. Object ≤ **5 GB**; metadata ≤ **2 KB**.
- Go functions cannot use Blobs. Local dev (Netlify Dev) uses a sandboxed store, no production data.
- Deploy deletion removes only deploy-specific stores; site-wide data needs your own expiry logic.
- Not part of HIPAA-compliant hosting.
- Upgrading from `@netlify/blobs` ≤ 6.5.0 to ≥ 7.0.0 hides old site-wide data until
  `netlify recipes blobs-migrate <store>` is run. (Manna uses 11.1.12.)

## Sensitive data (doc's advice)
- "Do not allow incoming requests for arbitrary keys"; scope keys with something callers cannot tamper with.
- Review build plugins from npm for malicious blob access.

## Manna usage (opinion)
| Store | Kind | Consistency | Notes |
|---|---|---|---|
| `recipes` | site-wide in prod, deploy store in previews (see `recipe.mts`) | strong | 30-day TTL in metadata; daily Claude counter via CAS |
| `jobs`, `proposals` | site-wide | strong | one writer per job; status transitions with `onlyIfMatch` |
| `audit` | site-wide | strong | write with `onlyIfNew` so entries are never overwritten |
| login lockout | site-wide | strong | key = hash of IP, CAS counter (Netlify `rateLimit` window max is 180 s) |
- Because site-wide stores are shared with Deploy Previews, preview code can corrupt production
  state; `recipe.mts` already switches to `getDeployStore` outside production. Do the same for
  console stores, or give previews no console secrets.
