// Minimal token bucket with a FIFO queue — a self-contained stand-in for
// src/lib/rate-limiter.ts so the fake-timer technique can be shown in isolation.
// Uses the GLOBAL setTimeout/Date.now (looked up at call time), so vi.useFakeTimers() controls it.
export class TokenBucket {
  private tokens: number;
  private last = Date.now();
  private readonly queue: Array<() => void> = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly perMinute: number, private readonly capacity: number) {
    if (perMinute <= 0 || capacity < 1) throw new Error("Invalid token bucket options");
    this.tokens = capacity;
  }

  get queueLength() {
    return this.queue.length;
  }

  acquire(): Promise<void> {
    this.refill();
    if (this.queue.length === 0 && this.tokens >= 1) {
      this.tokens -= 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.queue.push(resolve);
      this.schedule();
    });
  }

  private refill() {
    const now = Date.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) * this.perMinute) / 60_000);
    this.last = now;
  }

  private schedule() {
    if (this.timer !== null) return;
    const msPerToken = 60_000 / this.perMinute;
    const wait = Math.max(0, Math.ceil((1 - this.tokens) * msPerToken));
    this.timer = setTimeout(() => {
      this.timer = null;
      this.refill();
      while (this.queue.length > 0 && this.tokens >= 1) {
        this.tokens -= 1;
        this.queue.shift()!();
      }
      if (this.queue.length > 0) this.schedule();
    }, wait);
  }
}
