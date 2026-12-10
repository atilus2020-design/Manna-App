// docs/06 §1 scenario 5: the 16th product request inside one minute is queued by the client token bucket, not sent.
import { describe, it, expect } from "vitest";
import { TokenBucket, PRODUCT_RATE, type Clock } from "../src/lib/rate-limiter";

class Clk implements Clock {
  t = 0;
  timers: { at: number; fn: () => void }[] = [];
  now() { return this.t; }
  setTimeout(fn: () => void, ms: number) { const h = { at: this.t + ms, fn }; this.timers.push(h); return h; }
  clearTimeout(h: unknown) { this.timers = this.timers.filter((x) => x !== h); }
  async advanceTo(t: number) {
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at);
      const n = this.timers[0];
      if (!n || n.at > t) break;
      this.timers.shift(); this.t = n.at; n.fn();
      await Promise.resolve(); await Promise.resolve();
    }
    this.t = t;
  }
}

describe("OFF product token bucket", () => {
  it("lets at most 15 requests through in the first minute and queues the 16th", async () => {
    const clock = new Clk();
    const bucket = new TokenBucket({ ...PRODUCT_RATE, clock });
    const sentAt: number[] = [];
    for (let i = 0; i < 16; i++) void bucket.acquire().then(() => sentAt.push(clock.now()));
    await Promise.resolve();
    expect(sentAt.length).toBeLessThan(16); // burst is only the bucket capacity
    expect(bucket.waiting).toBe(true);
    await clock.advanceTo(59_999);
    expect(sentAt.filter((t) => t < 60_000).length).toBeLessThanOrEqual(15);
    expect(sentAt.length).toBeLessThan(16); // the 16th has not been sent within the first minute
    await clock.advanceTo(10 * 60_000);
    expect(sentAt.length).toBe(16); // ...but it is delivered later, not dropped
    expect(sentAt[15]).toBeGreaterThanOrEqual(60_000);
  });
});
