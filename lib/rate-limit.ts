/**
 * Fixed-window, in-memory rate limiter.
 *
 * Limitation: state lives in a single server process, so on serverless
 * platforms each instance has its own counters. Swap for a shared store
 * (e.g. Redis/Upstash) if strict global limits are required.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_LIMIT = 15;

// Periodically drop expired windows so the map cannot grow without bound.
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, val] of buckets) {
    if (now > val.resetAt) buckets.delete(key);
  }
}, DEFAULT_WINDOW_MS);
sweeper.unref?.();

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function rateLimit(
  key: string,
  { limit = DEFAULT_LIMIT, windowMs = DEFAULT_WINDOW_MS, now = Date.now() } = {}
): RateLimitResult {
  const entry = buckets.get(key);

  if (!entry || now > entry.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }

  entry.count++;
  const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
  if (entry.count > limit) {
    return { ok: false, remaining: 0, retryAfterSeconds };
  }
  return { ok: true, remaining: limit - entry.count, retryAfterSeconds: 0 };
}

/** Test helper. */
export function resetRateLimits() {
  buckets.clear();
}
