import { describe, it, expect } from "vitest";
import { TokenBucket, PRODUCT_RATE, SEARCH_RATE, type Clock } from "../src/lib/rate-limiter";

/** Deterministic clock: timers fire only when advance() is called. */
class FakeClock implements Clock {
  t = 0;
  private timers: { at: number; fn: () => void; id: number }[] = [];
  private nextId = 1;
  now() {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number) {
    const id = this.nextId++;
    this.timers.push({ at: this.t + ms, fn, id });
    return id;
  }
  clearTimeout(id: unknown) {
    this.timers = this.timers.filter((x) => x.id !== id);
  }
  async advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at);
      const next = this.timers[0];
      if (!next || next.at > end) break;
      this.timers.shift();
      this.t = next.at;
      next.fn();
      await flush();
    }
    this.t = end;
    await flush();
  }
}

const flush = () => new Promise<void>((r) => queueMicrotask(r)).then(() => Promise.resolve());

function track(bucket: TokenBucket, n: number) {
  const done: number[] = [];
  for (let i = 0; i < n; i++) bucket.acquire().then(() => done.push(i));
  return done;
}

describe("TokenBucket", () => {
  it("allows a burst up to capacity immediately, then queues", async () => {
    const clock = new FakeClock();
    const b = new TokenBucket({ perMinute: 10, capacity: 3, clock });
    const done = track(b, 5);
    await flush();
    expect(done).toEqual([0, 1, 2]);
    expect(b.waiting).toBe(true);
    expect(b.queueLength).toBe(2);
  });

  it("releases queued requests at the sustained rate, in FIFO order", async () => {
    const clock = new FakeClock();
    const b = new TokenBucket({ perMinute: 10, capacity: 1, clock }); // one per 6 s
    const done = track(b, 3);
    await flush();
    expect(done).toEqual([0]);
    await clock.advance(5999);
    expect(done).toEqual([0]);
    await clock.advance(1);
    expect(done).toEqual([0, 1]);
    await clock.advance(6000);
    expect(done).toEqual([0, 1, 2]);
    expect(b.waiting).toBe(false);
  });

  it("refills over time but never above capacity", async () => {
    const clock = new FakeClock();
    const b = new TokenBucket({ perMinute: 6, capacity: 2, clock });
    track(b, 2);
    await flush();
    await clock.advance(10 * 60_000); // long idle
    const done = track(b, 3);
    await flush();
    expect(done).toEqual([0, 1]); // only `capacity` immediately
  });

  it("never exceeds capacity + perMinute in any rolling minute (product and search budgets)", async () => {
    for (const [rate, offLimit] of [[PRODUCT_RATE, 15], [SEARCH_RATE, 10]] as const) {
      const clock = new FakeClock();
      const b = new TokenBucket({ ...rate, clock });
      const times: number[] = [];
      for (let i = 0; i < 40; i++) b.acquire().then(() => times.push(clock.now()));
      await flush();
      await clock.advance(10 * 60_000);
      expect(times.length).toBe(40);
      for (let i = 0; i < times.length; i++) {
        const inWindow = times.filter((t) => t >= times[i] && t < times[i] + 60_000).length;
        expect(inWindow).toBeLessThanOrEqual(rate.capacity + rate.perMinute);
        expect(inWindow).toBeLessThan(offLimit);
      }
    }
  });

  it("notifies subscribers when waiting starts and ends", async () => {
    const clock = new FakeClock();
    const b = new TokenBucket({ perMinute: 60, capacity: 1, clock });
    const events: boolean[] = [];
    const unsubscribe = b.subscribe((w) => events.push(w));
    track(b, 1);
    await flush();
    expect(events).toEqual([]); // no wait needed
    track(b, 2);
    await flush();
    expect(events).toEqual([true]);
    await clock.advance(2000);
    expect(events).toEqual([true, false]);
    unsubscribe();
    track(b, 2);
    await flush();
    expect(events).toEqual([true, false]);
  });

  it("schedule() runs the function after acquiring a token", async () => {
    const clock = new FakeClock();
    const b = new TokenBucket({ perMinute: 60, capacity: 1, clock });
    await expect(b.schedule(async () => 42)).resolves.toBe(42);
    let ran = false;
    const p = b.schedule(async () => {
      ran = true;
    });
    await flush();
    expect(ran).toBe(false);
    await clock.advance(1000);
    await p;
    expect(ran).toBe(true);
  });

  it("rejects invalid options", () => {
    expect(() => new TokenBucket({ perMinute: 0, capacity: 1 })).toThrow();
    expect(() => new TokenBucket({ perMinute: 1, capacity: 0 })).toThrow();
  });
});
