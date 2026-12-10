// Client-side politeness layer for Open Food Facts (see docs/01 §3–4).
// A token bucket per request type with a FIFO queue. Requests over budget wait;
// subscribers are told when anything is waiting so the UI can say
// "Waiting a moment to be polite to Open Food Facts…".

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export interface TokenBucketOptions {
  /** Sustained rate: tokens added per minute. */
  perMinute: number;
  /**
   * Burst size (bucket capacity). Worst case in any rolling 60 s window is
   * `capacity + perMinute`, so keep capacity small enough to stay under OFF's
   * published per-IP limit.
   */
  capacity: number;
  clock?: Clock;
  name?: string;
}

type Listener = (waiting: boolean) => void;

export class TokenBucket {
  readonly name: string;
  private readonly perMinute: number;
  private readonly capacity: number;
  private readonly clock: Clock;
  private tokens: number;
  private last: number;
  private readonly queue: Array<() => void> = [];
  private timer: unknown = null;
  private readonly listeners = new Set<Listener>();

  constructor(opts: TokenBucketOptions) {
    if (opts.perMinute <= 0 || opts.capacity < 1) throw new Error("Invalid token bucket options");
    this.name = opts.name ?? "bucket";
    this.perMinute = opts.perMinute;
    this.capacity = opts.capacity;
    this.clock = opts.clock ?? systemClock;
    this.tokens = opts.capacity;
    this.last = this.clock.now();
  }

  /** True while at least one request is queued waiting for a token. */
  get waiting(): boolean {
    return this.queue.length > 0;
  }

  get queueLength(): number {
    return this.queue.length;
  }

  /** Subscribe to waiting-state changes. Returns an unsubscribe function. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Resolves when a token has been taken for one request. */
  acquire(): Promise<void> {
    this.refill();
    if (this.queue.length === 0 && this.tokens >= 1) {
      this.tokens -= 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const wasWaiting = this.waiting;
      this.queue.push(resolve);
      if (!wasWaiting) this.emit();
      this.scheduleDrain();
    });
  }

  /** Run `fn` once a token is available. */
  async schedule<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    return fn();
  }

  private refill(): void {
    const now = this.clock.now();
    const elapsed = Math.max(0, now - this.last);
    this.last = now;
    this.tokens = Math.min(this.capacity, this.tokens + (elapsed * this.perMinute) / 60_000);
  }

  private scheduleDrain(): void {
    if (this.timer !== null || this.queue.length === 0) return;
    const msPerToken = 60_000 / this.perMinute;
    const delay = Math.max(1, Math.ceil((1 - this.tokens) * msPerToken));
    this.timer = this.clock.setTimeout(() => {
      this.timer = null;
      this.drain();
    }, delay);
  }

  private drain(): void {
    this.refill();
    // Small epsilon guards against float rounding leaving 0.9999… tokens.
    while (this.queue.length > 0 && this.tokens >= 1 - 1e-9) {
      this.tokens = Math.max(0, this.tokens - 1);
      const next = this.queue.shift()!;
      next();
    }
    if (this.queue.length === 0) this.emit();
    else this.scheduleDrain();
  }

  private emit(): void {
    const w = this.waiting;
    for (const l of this.listeners) {
      try {
        l(w);
      } catch {
        /* a broken listener must not break the queue */
      }
    }
  }
}

// ---- App-wide limiters -------------------------------------------------
// OFF limits: product 15/min, search 10/min per IP. Our budget: 10/min and
// 6/min sustained with small bursts, so the worst rolling minute is 13 and 8.
export const PRODUCT_RATE = { perMinute: 10, capacity: 3 } as const;
export const SEARCH_RATE = { perMinute: 6, capacity: 2 } as const;

export const productLimiter = new TokenBucket({ ...PRODUCT_RATE, name: "product" });
export const searchLimiter = new TokenBucket({ ...SEARCH_RATE, name: "search" });

/** True when any OFF request is waiting for the rate limiter. */
export function isWaitingForOff(): boolean {
  return productLimiter.waiting || searchLimiter.waiting;
}

/**
 * Subscribe to the combined "waiting to be polite" state of both limiters.
 * The callback fires only when the combined state changes.
 */
export function subscribeWaiting(listener: (waiting: boolean) => void): () => void {
  let last = isWaitingForOff();
  const onChange = () => {
    const now = isWaitingForOff();
    if (now !== last) {
      last = now;
      listener(now);
    }
  };
  const a = productLimiter.subscribe(onChange);
  const b = searchLimiter.subscribe(onChange);
  return () => {
    a();
    b();
  };
}

export const WAITING_MESSAGE = "Waiting a moment to be polite to Open Food Facts…";
