import { NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { clientKey, rateLimit } from "@/lib/push/rate-limit";

/**
 * Abuse protection for anonymous routes that write to the database.
 *
 * The original version used the in-memory limiter and silently did nothing on
 * Vercel: every serverless isolate has its own Map, so each request got a fresh
 * allowance. Measured live — seven posts to a 5-request endpoint all returned
 * 201. A quota that lives in process memory is not a quota on serverless.
 *
 * `RequestThrottle` is the shared version. The increment and the window reset
 * happen in one atomic UPSERT, so concurrent requests cannot race past the
 * limit. The counter is keyed per route as well as per address, so a burst of
 * feedback cannot eat somebody's checkout allowance.
 *
 * Falls back to the in-memory limiter only when there is no database; in that
 * deployment nothing is being persisted anyway.
 */

interface ThrottleRow {
  count: number;
  resetAt: Date;
}

/** Occasionally sweep abandoned keys so the table does not grow forever. */
let lastSweep = 0;
const SWEEP_EVERY_MS = 60 * 60_000;

export async function publicWriteLimit(
  request: Request,
  action: string,
  limit: number,
  windowMs: number,
): Promise<NextResponse | null> {
  const key = `public:${action}:${clientKey(request)}`;

  if (!hasDatabase()) {
    const local = rateLimit(key, limit, windowMs);
    return local.ok ? null : overLimit(local.retryAfter);
  }

  const resetAt = new Date(Date.now() + windowMs);

  try {
    const rows = await prisma.$queryRaw<ThrottleRow[]>`
      INSERT INTO "RequestThrottle" ("key", "count", "resetAt")
      VALUES (${key}, 1, ${resetAt})
      ON CONFLICT ("key") DO UPDATE
         SET "count" = CASE
               WHEN "RequestThrottle"."resetAt" <= NOW() THEN 1
               ELSE "RequestThrottle"."count" + 1
             END,
             "resetAt" = CASE
               WHEN "RequestThrottle"."resetAt" <= NOW() THEN ${resetAt}
               ELSE "RequestThrottle"."resetAt"
             END
      RETURNING "count", "resetAt"
    `;

    const now = Date.now();
    if (now - lastSweep > SWEEP_EVERY_MS) {
      lastSweep = now;
      // Best effort: a failed sweep must never reject the request it accompanies.
      void prisma.$executeRaw`
        DELETE FROM "RequestThrottle" WHERE "resetAt" < NOW() - INTERVAL '1 day'
      `.catch(() => undefined);
    }

    const row = rows[0];
    if (!row || row.count <= limit) return null;
    const retryAfter = Math.max(1, Math.ceil((row.resetAt.getTime() - now) / 1000));
    return overLimit(retryAfter);
  } catch (error) {
    // A throttle outage must not take a checkout or a contact form down.
    // Log it: a silent fallback means an unprotected route looks protected.
    console.error("[throttle] shared limiter unavailable, allowing request", action, error);
    return null;
  }
}

function overLimit(retryAfter: number): NextResponse {
  return NextResponse.json(
    { error: "Too many requests. Please try again in a few minutes." },
    { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } },
  );
}
