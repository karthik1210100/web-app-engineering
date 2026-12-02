// Fixed-window limiter. In memory, so it counts per process: run one instance,
// or move the counter to Redis (INCR + EXPIRE) before running several.
export interface RateLimiter {
  /** Records one hit; returns the seconds to wait when over the limit, else 0. */
  hit(key: string, now: number): number;
}

export function memoryRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }): RateLimiter {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return {
    hit(key, now) {
      if (windows.size > 10_000) for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k); // bound memory
      const w = windows.get(key);
      if (!w || w.resetAt <= now) {
        windows.set(key, { count: 1, resetAt: now + windowMs });
        return 0;
      }
      w.count += 1;
      return w.count > limit ? Math.ceil((w.resetAt - now) / 1000) : 0;
    },
  };
}
