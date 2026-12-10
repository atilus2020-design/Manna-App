# api-integration-expert examples: how each was verified

All three are single-file TypeScript using only erasable syntax, so Node 22 runs them directly (type stripping). None touches the network: example 01 uses a mocked `fetch` that serves Manna's recorded fixtures in `tests/fixtures/off/`; 02 and 03 use a fake clock.

Verified on 2026-12-10, Node v22.23.5, TypeScript 7.0.2 (repo `node_modules`). The files were copied to the scratchpad (`/tmp/claude-0/s/945604994895/scratchpad/api-integration-expert/`) and run there. Nothing was added to `src/` or `tests/`.

## Type-check (all three): PASS
```
# scratchpad tsconfig.json: strict, module NodeNext, erasableSyntaxOnly, types ["node"] from the repo's node_modules/@types, files = the 3 examples
$ node_modules/.bin/tsc --noEmit -p <scratchpad>/tsconfig.json
tsc exit=0
```

## 01-fetch-product-v3.ts: PASS
Typed v3 fetch with `fields=`, a `found | not_found | error` result, HTTP 404 + `result.id: "product_not_found"` mapped to `not_found`, 429/5xx mapped to retryable errors, extra fields dropped.
```
$ OFF_FIXTURES=/home/user/Manna-App/tests/fixtures/off node 01-fetch-product-v3.ts
ok - Nutella found with typed product
ok - missing nova_group stays undefined (unknown), not 0
ok - extra fields dropped
ok - ham carries en:e250
ok - HTTP 404 + product_not_found -> not_found (no throw)
ok - 503 -> retryable server error
ok - every request sends fields=
["found","found","not_found","error"]
```
(Run from its place in the repo, `OFF_FIXTURES` is not needed; the default path resolves to `tests/fixtures/off`.)

## 02-token-bucket-fake-clock.ts: PASS
Greedy client against a bucket (capacity 3, 10/min) for 10 simulated minutes; counts the worst closed 60 s window.
```
$ node 02-token-bucket-fake-clock.ts
manna (C=3,R=10): 102 reads in 10 min, worst rolling minute = 13
naive (C=3,R=15): 152 reads in 10 min, worst rolling minute = 18
first 5 manna send times (ms): 0, 0, 0, 6000, 12000
ok - worst rolling minute 13 < 15; naive 18 > 15
```
Lesson: worst case = capacity + rate. Setting the rate equal to OFF's limit (15/min) with any burst breaks the limit.
Note: the first run counted a half-open window `[t, t+60s)` and got 12; the example now counts the closed window, which is the conservative reading and matches the C+R bound.

## 03-cache-first-ttl.ts: PASS
In-memory cache keyed `off:product:{barcode}`: found fresh 7 days then stale-while-revalidate; not-found cached 24 h; errors never cached; concurrent lookups share one request.
```
$ node 03-cache-first-ttl.ts
t=0   first scan Nutella: found/network (network calls so far: 1)
t=0   rescan Nutella: found/cache (network calls so far: 1)
t=6d  Nutella still fresh: found/cache (network calls so far: 1)
t=8d  Nutella stale, revalidating: found/stale (network calls so far: 2)
t=8d  Nutella after revalidate: found/cache (network calls so far: 2)
t=0   two concurrent unknown scans -> not_found,not_found (calls: 3)
t=23h unknown barcode cached: not_found/cache (network calls so far: 3)
t=25h unknown barcode expired: not_found/network (network calls so far: 4)
error 1: error/network (network calls so far: 5)
error 2 (not cached): error/network (network calls so far: 6)
ok - sources network,cache,cache,stale,cache,cache,network,network,network; 6 network calls for 11 lookups
```
