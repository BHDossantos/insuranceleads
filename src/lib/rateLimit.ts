// Best-effort, in-memory, fixed-window rate limiter for the public quote endpoint.
//
// Limits are per server instance: on serverless hosting each warm instance keeps
// its own counts and they reset on a cold start, so this slows down a single
// flooding client but is not a hard global limit. No new dependency is needed.

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the caller's window resets (only meaningful when blocked). */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitResult;
}

export function createRateLimiter(opts: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const { limit, windowMs } = opts;
  const maxKeys = opts.maxKeys ?? 10_000;
  const hits = new Map<string, { count: number; resetAt: number }>();

  function prune(now: number) {
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
    // Still too many distinct callers in one window: drop the oldest entries so
    // memory stays bounded (Map keeps insertion order).
    while (hits.size >= maxKeys) {
      const oldest = hits.keys().next().value;
      if (oldest === undefined) break;
      hits.delete(oldest);
    }
  }

  return {
    check(key: string, now = Date.now()): RateLimitResult {
      let entry = hits.get(key);
      if (!entry || entry.resetAt <= now) {
        if (!entry && hits.size >= maxKeys) prune(now);
        entry = { count: 0, resetAt: now + windowMs };
        hits.set(key, entry);
      }
      entry.count += 1;
      if (entry.count > limit) {
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
      }
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}
