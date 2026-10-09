/**
 * Fixed-window rate limiter kept in the Worker isolate's memory.
 *
 * Best effort: each Cloudflare isolate keeps its own counters, so the effective limit can
 * be higher under heavy load across many isolates. It still stops a single client from
 * hammering the endpoint (and the Firestore reads behind it) without any paid service.
 * For a hard global limit, add a Cloudflare WAF rate-limiting rule (1 rule is free).
 */
export function createRateLimiter({ limit, windowMs, maxKeys = 10000, now = () => Date.now() }) {
  const windows = new Map();

  const prune = (t) => {
    for (const [key, w] of windows) {
      if (t >= w.resetAt) windows.delete(key);
    }
    while (windows.size > maxKeys) {
      windows.delete(windows.keys().next().value);
    }
  };

  return {
    check(key) {
      const t = now();
      let w = windows.get(key);
      if (!w || t >= w.resetAt) {
        w = { count: 0, resetAt: t + windowMs };
        windows.delete(key);
        windows.set(key, w);
      }
      w.count += 1;
      if (windows.size > maxKeys) prune(t);
      return {
        allowed: w.count <= limit,
        remaining: Math.max(0, limit - w.count),
        retryAfterSec: Math.max(1, Math.ceil((w.resetAt - t) / 1000))
      };
    },
    size: () => windows.size
  };
}
