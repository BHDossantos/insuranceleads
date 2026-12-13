import { describe, expect, it } from "vitest";
import { createRateLimiter } from "./rateLimit";

describe("createRateLimiter", () => {
  it("allows up to the limit per key, then blocks until the window resets", () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 });
    const t0 = 1_000_000;
    expect(limiter.check("1.2.3.4", t0).allowed).toBe(true);
    expect(limiter.check("1.2.3.4", t0 + 1).allowed).toBe(true);
    expect(limiter.check("1.2.3.4", t0 + 2).allowed).toBe(true);
    const blocked = limiter.check("1.2.3.4", t0 + 3);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(60);
    // Another caller is unaffected.
    expect(limiter.check("5.6.7.8", t0 + 3).allowed).toBe(true);
    // After the window the first caller may try again.
    expect(limiter.check("1.2.3.4", t0 + 60_000).allowed).toBe(true);
  });

  it("keeps memory bounded when many distinct callers arrive", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 5 });
    for (let i = 0; i < 50; i++) expect(limiter.check(`10.0.0.${i}`, 1_000).allowed).toBe(true);
    // The most recent caller is still tracked.
    expect(limiter.check("10.0.0.49", 1_001).allowed).toBe(false);
  });
});
