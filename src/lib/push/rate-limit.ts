/**
 * Fixed-window limiter for the push endpoints.
 *
 * There is no Redis in this deployment, so this is deliberately the smallest
 * thing that stops a script from writing installation rows in a loop. It is per
 * server process: on a multi-instance host each instance keeps its own count,
 * which is a speed bump, not a quota. That is stated here rather than implied,
 * because the endpoints it protects (browser self-registration) are anonymous
 * by design.
 *
 * The public write routes use `lib/public-rate-limit` instead, which keeps the
 * same counters in Postgres — an in-memory quota does not survive serverless
 * isolates. This module remains the source of `clientKey` and the primitive
 * for the no-database fallback.
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

/** Stop an unbounded number of spoofed client keys from growing the map. */
const MAX_BUCKETS = 5_000;

export interface RateLimitResult {
  ok: boolean;
  /** Seconds until the window resets; only meaningful when `ok` is false. */
  retryAfter: number;
}

export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    if (buckets.size >= MAX_BUCKETS) {
      // Drop the expired entries first; if that is not enough, start over.
      for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
      if (buckets.size >= MAX_BUCKETS) buckets.clear();
    }
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }

  existing.count += 1;
  if (existing.count > limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  return { ok: true, retryAfter: 0 };
}

/**
 * Best-effort caller identity. Behind Vercel the client address arrives in
 * `x-forwarded-for`; locally there is none, and a constant key is fine because
 * a developer is the only caller.
 */
export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first || request.headers.get("x-real-ip") || "local";
}
