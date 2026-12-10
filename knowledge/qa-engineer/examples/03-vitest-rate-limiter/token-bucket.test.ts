import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TokenBucket } from "./token-bucket";

// Manna budget from docs/README: 10 product reads/min on the client (OFF allows 15/min per IP).
const PER_MINUTE = 10;
const CAPACITY = 5;
const MS_PER_TOKEN = 60_000 / PER_MINUTE; // 6000 ms

function track(bucket: TokenBucket, n: number) {
  const done: number[] = [];
  for (let i = 0; i < n; i++) void bucket.acquire().then(() => done.push(i));
  return done;
}

describe("TokenBucket with vi.useFakeTimers", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-10T09:00:00Z") }); // fakes setTimeout AND Date
  });
  afterEach(() => {
    vi.useRealTimers(); // also discards any pending fake timers
  });

  it("serves the burst immediately and queues the rest", async () => {
    const bucket = new TokenBucket(PER_MINUTE, CAPACITY);
    const done = track(bucket, CAPACITY + 2);

    await vi.advanceTimersByTimeAsync(0); // flush promise callbacks, no time passes
    expect(done).toEqual([0, 1, 2, 3, 4]);
    expect(bucket.queueLength).toBe(2);
    expect(vi.getTimerCount()).toBe(1); // exactly one drain timer, not one per request
  });

  it("releases one queued request per token interval, in FIFO order", async () => {
    const bucket = new TokenBucket(PER_MINUTE, CAPACITY);
    const done = track(bucket, CAPACITY + 2);
    await vi.advanceTimersByTimeAsync(0);

    await vi.advanceTimersByTimeAsync(MS_PER_TOKEN - 1);
    expect(done).toHaveLength(5); // 1 ms early: still waiting

    await vi.advanceTimersByTimeAsync(1);
    expect(done).toEqual([0, 1, 2, 3, 4, 5]);

    await vi.advanceTimersByTimeAsync(MS_PER_TOKEN);
    expect(done).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(vi.getTimerCount()).toBe(0); // queue empty, no stray timers
  });

  it("never exceeds capacity + perMinute in any 60 s window", async () => {
    const bucket = new TokenBucket(PER_MINUTE, CAPACITY);
    const done = track(bucket, 100);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(done.length).toBeLessThanOrEqual(CAPACITY + PER_MINUTE);
    expect(done.length).toBe(15); // 5 burst + 10 refilled
  });

  it("refills from elapsed wall-clock time (Date is faked too)", async () => {
    const bucket = new TokenBucket(PER_MINUTE, CAPACITY);
    track(bucket, CAPACITY); // drain the bucket
    await vi.advanceTimersByTimeAsync(0);

    vi.setSystemTime(Date.now() + 3 * MS_PER_TOKEN); // clock jumps; no timers fire
    const done = track(bucket, 3);
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toEqual([0, 1, 2]);
  });

  it("shows why the Async variant matters", async () => {
    const bucket = new TokenBucket(PER_MINUTE, CAPACITY);
    const done = track(bucket, CAPACITY + 1);
    vi.advanceTimersByTime(MS_PER_TOKEN); // sync: the timer fires, but no .then callback (burst or queued) has run yet
    expect(done).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(0); // let microtasks settle
    expect(done).toHaveLength(6);
  });
});
