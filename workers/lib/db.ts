import { PrismaClient } from "@prisma/client";

/**
 * Neon suspends the compute when it is idle, and the *first* connection after a
 * pause is routinely dropped while it wakes. Prisma reports that as
 *
 *     Can't reach database server at `ep-….neon.tech:5432`
 *
 * which is the same sentence it uses for a genuinely dead database, so a cold
 * start looks exactly like an outage. Two things make it survivable:
 *
 *   1. a longer connect timeout, so the wake has time to finish;
 *   2. one retry, because the dropped connection happens before the wake.
 *
 * With both, a cold start costs two seconds instead of an entire red run — the
 * previous behaviour was a scout that discovered 680 URLs and then wrote none.
 *
 * `pool_timeout` is raised for the same reason: eight bots booting together on
 * a serverless endpoint queue for connections, and the default 10s gives up long
 * before Neon has finished waking.
 */
function withPoolSettings(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  const params: string[] = [];
  if (!/[?&]connect_timeout=/.test(raw)) params.push("connect_timeout=30");
  if (!/[?&]pool_timeout=/.test(raw)) params.push("pool_timeout=30");
  if (params.length === 0) return raw;
  return `${raw}${raw.includes("?") ? "&" : "?"}${params.join("&")}`;
}

const base = new PrismaClient({
  log: ["warn", "error"],
  datasourceUrl: withPoolSettings(process.env.DATABASE_URL),
});

/**
 * The shapes Neon's wake produces; anything else is a real error and rethrows.
 * Returns a short reason for the log line when the failure is just a cold start.
 */
function coldStartReason(error: unknown): string | null {
  const message = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, " ");
  const wake = /Can't reach database server|Connection reset|ECONNRESET|Timed out|P1001|P1002/i;
  if (!wake.test(message)) return null;
  const matched = message.match(/Can't reach database server at [^ ]+|Connection reset by peer|Timed out[^.]*/i);
  return (matched?.[0] ?? message).slice(0, 120);
}

/**
 * One client for the whole worker process, with the cold-start retry applied to
 * every operation. The workers talk to the same Neon database the Next app
 * uses, so nothing needs an API hop for reads.
 */
export const db = base.$extends({
  query: {
    async $allOperations({ args, query }) {
      try {
        return await query(args);
      } catch (error) {
        const reason = coldStartReason(error);
        if (!reason) throw error;
        // Prisma has already printed the raw error, and it reads like an outage.
        // Say what it actually is, so nobody chases a database that is fine.
        console.warn(`db: cold start (${reason}) — retrying once in 2s`);
        await new Promise((resolve) => setTimeout(resolve, 2000));
        return await query(args);
      }
    },
  },
});

export async function shutdown() {
  await base.$disconnect();
}

