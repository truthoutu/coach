import { NextResponse } from "next/server";
import { clientKey, rateLimit } from "@/lib/push/rate-limit";

/**
 * Abuse protection for anonymous routes that write to the database.
 *
 * The generic limiter lives in `push/rate-limit` because that is where it was
 * born; this wrapper names the buckets per route, so a burst of feedback
 * submissions cannot consume somebody's push-registration allowance.
 *
 * Still a per-process fixed window — a speed bump on a multi-instance host, not
 * a quota. That is enough to stop a loop on one machine from writing thousands
 * of rows; it is not meant to survive a distributed flood.
 *
 * Returns a ready-to-use 429 response when the caller is over the limit, or
 * null when the request may proceed.
 */
export function publicWriteLimit(
  request: Request,
  action: string,
  limit: number,
  windowMs: number,
): NextResponse | null {
  const result = rateLimit(`public:${action}:${clientKey(request)}`, limit, windowMs);
  if (result.ok) return null;
  return NextResponse.json(
    { error: "Too many requests. Please try again in a few minutes." },
    {
      status: 429,
      headers: {
        "Retry-After": String(result.retryAfter),
        "Cache-Control": "no-store",
      },
    },
  );
}
