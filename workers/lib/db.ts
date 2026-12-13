// Before anything reads `process.env`: `db.ts` is imported by bots *before*
// `lib/env.ts`, so without this the pool URL was resolved from `DATABASE_URL`
// and `WORKERS_DATABASE_URL` was silently ignored — the one variable whose whole
// purpose is to be picked up here. `dotenv` never overwrites a real env var.
import "dotenv/config";
import { PrismaClient, type Prisma } from "@prisma/client";
import type { QueryOptionsCbArgs } from "@prisma/client/runtime/library";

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
 * The fix is a connect timeout long enough for the wake plus a retry after it.
 * The *shape* of that pair matters more than either number:
 *
 *   • connect_timeout is 10s, not 30s. A 30s timeout with a retry means one
 *     cold start can stall 60s+ before anything happens at all — long enough to
 *     trip a container start timeout. Measured against this project's own
 *     database: the stock 5s timeout failed on a paused compute, 15s succeeded,
 *     so the wake window is single-digit seconds.
 *   • the backoff is 4s then 12s, not 2s. Two seconds after a 30s timeout was a
 *     token gesture; two seconds after a 10s one is a coin flip. Backoff
 *     belongs on the time axis, not compensated for on the timeout axis.
 *
 * `pool_timeout` is the *local* pool's wait for a free connection — not a
 * substitute for sizing the pool. Eight bots share this one client, so the
 * limit is made explicit below instead of being left at Prisma's cpu-derived
 * default (typically 9 on a 4-vCPU box: the number that produced the original
 * pool-exhaustion errors while each bot looked fine on its own).
 */
const CONNECT_TIMEOUT_SECONDS = 10;
const POOL_TIMEOUT_SECONDS = 20;
/** Retries after the first attempt; the values are the backoff between them. */
const RETRY_BACKOFF_MS = [4_000, 12_000];

/**
 * Query-string settings. A URL that already carries its own `connect_timeout`
 * wins, so this can never fight a deliberate deployment setting.
 */
function withPoolSettings(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  const params: string[] = [];
  if (!/[?&]connect_timeout=/.test(raw)) params.push(`connect_timeout=${CONNECT_TIMEOUT_SECONDS}`);
  if (!/[?&]pool_timeout=/.test(raw)) params.push(`pool_timeout=${POOL_TIMEOUT_SECONDS}`);
  // Opt-in, because the right number depends on the box. Unset keeps Prisma's
  // default, which is the safe change to make without knowing the vCPU count.
  const limit = process.env.DB_CONNECTION_LIMIT;
  if (limit && /^\d+$/.test(limit) && !/[?&]connection_limit=/.test(raw)) {
    params.push(`connection_limit=${limit}`);
  }
  if (params.length === 0) return raw;
  return `${raw}${raw.includes("?") ? "&" : "?"}${params.join("&")}`;
}

/**
 * Neon offers the same database on two hostnames: the direct one and the pooled
 * one (`…-pooler…`, pgbouncer). On the direct endpoint each of the eight
 * workers opens its own sessions, which is what exhausts the limit; the pooled
 * host multiplexes them. A wrong hostname stays invisible until the pool times
 * out, so it is checked once, at boot, and said out loud.
 *
 * The advice names `WORKERS_DATABASE_URL` because that is the variable which
 * fixes this without side effects. `DATABASE_URL` stays direct: `prisma migrate`
 * needs a session that can run DDL, and this schema is frozen, so there is no
 * `directUrl` available to give the two uses different hosts.
 */
function warnIfDirectNeonEndpoint(raw: string | undefined, source: string): void {
  if (!raw) return;
  let host: string;
  try {
    host = new URL(raw).hostname;
  } catch {
    return;
  }
  if (!/\.neon\.tech$/i.test(host)) return;
  if (/pooler/i.test(host)) return;
  const [endpoint, ...rest] = host.split(".");
  console.warn(
    `[db] ${source} uses the direct Neon endpoint (${host}), not the pooled one ` +
      `(${[`${endpoint}-pooler`, ...rest].join(".")}). Each worker holds its own ` +
      `connection there; the pooled host multiplexes them. Set WORKERS_DATABASE_URL ` +
      `to the pooled host — DATABASE_URL stays direct for prisma migrate.`,
  );
}

/**
 * Which URL the workers use.
 *
 * `WORKERS_DATABASE_URL` is optional and, when set, wins for this process only.
 * That is the whole point: the app and migrations keep the direct endpoint,
 * eight crons get the multiplexed one, and the frozen schema stays frozen.
 */
const source = process.env.WORKERS_DATABASE_URL ? "WORKERS_DATABASE_URL" : "DATABASE_URL";
const datasourceUrl = withPoolSettings(process.env.WORKERS_DATABASE_URL ?? process.env.DATABASE_URL);
warnIfDirectNeonEndpoint(datasourceUrl, source);
if (datasourceUrl) {
  console.log(
    `[db] pool connect_timeout=${CONNECT_TIMEOUT_SECONDS}s pool_timeout=${POOL_TIMEOUT_SECONDS}s ` +
      `connection_limit=${process.env.DB_CONNECTION_LIMIT ?? "prisma default"} from ${source}`,
  );
}

/**
 * The two failures we can survive, and the difference between them.
 *
 * Pool exhaustion is deliberately *not* folded into "cold start": it means a
 * query is holding a connection while the pool is full, and calling that a wake
 * is how the original pool bug stayed invisible for so long.
 */
type Failure = { kind: "cold-start" | "pool"; reason: string };

function classify(error: unknown): Failure | null {
  const message = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, " ");

  // P2024 is the pool wait expiring. Checked first: its message also contains
  // "Timed out", which the cold-start pattern below would otherwise claim.
  if (/P2024|Timed out fetching a new connection from the connection pool/i.test(message)) {
    return { kind: "pool", reason: "connection pool exhausted" };
  }

  const wake = /Can't reach database server|Connection reset|ECONNRESET|Timed out|P1001|P1002/i;
  if (!wake.test(message)) return null;
  const matched = message.match(/Can't reach database server at [^ ]+|Connection reset by peer|Timed out[^.]*/i);
  return { kind: "cold-start", reason: (matched?.[0] ?? message).slice(0, 120) };
}

const base = new PrismaClient({
  // Keep "error": dropping it to silence the cold-start line also silences every
  // runtime query error. The noise is one *message*, so it is filtered as one
  // below — by text, not by level.
  log: [
    { emit: "event", level: "error" },
    { emit: "stdout", level: "warn" },
  ],
  errorFormat: "minimal",
  datasourceUrl,
});

base.$on("error", (event: Prisma.LogEvent) => {
  // The retry layer already reports a cold start in a line that says what it is;
  // the raw Prisma copy of it reads like a dead database. Anything else is a
  // real query error and keeps the `prisma:error` prefix.
  if (classify(event.message)) return;
  console.error(`prisma:error ${event.message}`);
});

/**
 * One client for the whole worker process, with the cold-start retry applied to
 * every operation. The workers talk to the same Neon database the Next app
 * uses, so nothing needs an API hop for reads.
 */
export const db = base.$extends({
  query: {
    async $allOperations({ args, query }: QueryOptionsCbArgs) {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await query(args);
        } catch (error) {
          const failure = classify(error);
          if (!failure || attempt >= RETRY_BACKOFF_MS.length) throw error;

          const wait = RETRY_BACKOFF_MS[attempt];
          const of = `${attempt + 1}/${RETRY_BACKOFF_MS.length}`;
          if (failure.kind === "pool") {
            // Loud: this is the steady-state failure the boot fix does not
            // cover. Retrying buys time; it does not free the connection that
            // somebody is holding across an await.
            console.error(
              `[db] ALARM: ${failure.reason} (${of}) — a query is holding a connection. ` +
                `Retrying in ${wait / 1000}s. Check for I/O awaited inside a transaction.`,
            );
          } else {
            console.warn(`db: cold start (${failure.reason}) — retrying in ${wait / 1000}s (${of})`);
          }

          await new Promise((resolve) => setTimeout(resolve, wait));
        }
      }
    },
  },
});

export async function shutdown() {
  await base.$disconnect();
}

