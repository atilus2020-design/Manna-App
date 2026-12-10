// Example 02: token-bucket limiter that stays under OFF's 15 product reads/min, proven with a fake clock.
// Run:  node knowledge/api-integration-expert/examples/02-token-bucket-fake-clock.ts
//
// Bucket: capacity C tokens, refilled continuously at R per minute. Worst case in any rolling
// 60 s window is C + R (a full bucket drained at t=0, then everything refilled during the minute).
// Manna's product budget is R=10, C=3 -> worst 13 < 15 (OFF limit). The demo also shows that
// R=15, C=3 would break the limit (18), so "rate = limit" is not enough on its own.

export interface Clock { now(): number }

export class TokenBucket {
  private tokens: number;
  private last: number;
  private readonly perMs: number;
  private readonly capacity: number;
  private readonly clock: Clock;
  // No TS parameter properties: Node's type stripping only accepts erasable syntax.
  constructor(capacity: number, perMinute: number, clock: Clock) {
    this.capacity = capacity;
    this.clock = clock;
    this.tokens = capacity;
    this.last = clock.now();
    this.perMs = perMinute / 60_000;
  }
  /** Take a token if one is available; otherwise return ms to wait. */
  tryTake(): { ok: true } | { ok: false; waitMs: number } {
    const t = this.clock.now();
    this.tokens = Math.min(this.capacity, this.tokens + (t - this.last) * this.perMs);
    this.last = t;
    if (this.tokens >= 1) { this.tokens -= 1; return { ok: true }; }
    return { ok: false, waitMs: Math.ceil((1 - this.tokens) / this.perMs) };
  }
}

/** Greedy client: fires the instant a token exists, for `minutes`. Returns send timestamps. */
function simulate(capacity: number, perMinute: number, minutes: number): number[] {
  let now = 0;
  const clock: Clock = { now: () => now };
  const bucket = new TokenBucket(capacity, perMinute, clock);
  const sent: number[] = [];
  while (now < minutes * 60_000) {
    const r = bucket.tryTake();
    if (r.ok) sent.push(now);
    else now += r.waitMs; // the fake clock jumps exactly to the next token
  }
  return sent;
}

/** Maximum number of sends inside any closed window [t, t + 60 s] (conservative: edges count). */
function maxPerRollingMinute(sent: number[]): number {
  let max = 0, lo = 0;
  for (let hi = 0; hi < sent.length; hi++) {
    while (sent[hi] - sent[lo] > 60_000) lo++;
    max = Math.max(max, hi - lo + 1);
  }
  return max;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const OFF_PRODUCT_LIMIT = 15;
  const manna = simulate(3, 10, 10);
  const naive = simulate(3, 15, 10);
  const mannaMax = maxPerRollingMinute(manna);
  const naiveMax = maxPerRollingMinute(naive);
  console.log(`manna (C=3,R=10): ${manna.length} reads in 10 min, worst rolling minute = ${mannaMax}`);
  console.log(`naive (C=3,R=15): ${naive.length} reads in 10 min, worst rolling minute = ${naiveMax}`);
  console.log(`first 5 manna send times (ms): ${manna.slice(0, 5).join(", ")}`);
  if (mannaMax !== 13 || mannaMax >= OFF_PRODUCT_LIMIT) { console.error("FAIL: manna budget"); process.exit(1); }
  if (naiveMax <= OFF_PRODUCT_LIMIT) { console.error("FAIL: expected naive budget to exceed limit"); process.exit(1); }
  console.log(`ok - worst rolling minute ${mannaMax} < ${OFF_PRODUCT_LIMIT}; naive ${naiveMax} > ${OFF_PRODUCT_LIMIT}`);
}
