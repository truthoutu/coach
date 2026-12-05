import { db } from "./db.js";

export type Counters = {
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  /** Items looked at. Warden-only, and deliberately not an `AgentRun` column. */
  checked: number;
};

/**
 * Every bot opens one of these. It writes an `AgentRun` row on start and closes
 * it on finish, so `/admin/agents` always shows the truth even when a bot dies
 * halfway through.
 */
export function logger(bot: string) {
  const counters: Counters = { created: 0, updated: 0, skipped: 0, errors: 0, checked: 0 };
  let runId: string | null = null;

  const line = (level: string, message: string, extra?: unknown) => {
    const stamp = new Date().toISOString();
    const tail = extra === undefined ? "" : ` ${JSON.stringify(extra)}`;
    const out = `${stamp} [${bot}] ${level} ${message}${tail}`;
    if (level === "ERROR") console.error(out);
    else if (level === "WARN") console.warn(out);
    else console.log(out);
  };

  return {
    counters,
    info: (message: string, extra?: unknown) => line("INFO", message, extra),
    warn: (message: string, extra?: unknown) => line("WARN", message, extra),
    error: (message: string, extra?: unknown) => {
      counters.errors += 1;
      line("ERROR", message, extra);
    },
    async start() {
      // Retire the import-time row first: from here on, `logger` owns the run.
      const bootRetirement = await retireBoot(bot);
      if (bootRetirement.error) {
        line("WARN", "could not retire import-time row", bootRetirement.error.message);
      }
      try {
        const run = await db.agentRun.create({ data: { bot } });
        runId = run.id;
      } catch (error) {
        // A missing AgentRun table must not stop the bot from working.
        line("WARN", "could not open AgentRun row", (error as Error).message);
      }
    },
    async finish(notes?: string) {
      if (!runId) return;
      try {
        await db.agentRun.update({
          where: { id: runId },
          // Named columns, not `...counters`: the spread meant any new counter
          // that is not an AgentRun column made this write throw, and the throw
          // is swallowed below — so the run silently never closed.
          data: {
            created: counters.created,
            updated: counters.updated,
            skipped: counters.skipped,
            errors: counters.errors,
            finishedAt: new Date(),
            notes: notes?.slice(0, 2000) ?? null,
          },
        });
      } catch {
        // swallow: the work is done, the bookkeeping is best-effort
      }
    },
  };
}

export type Logger = ReturnType<typeof logger>;

/**
 * Write an `AgentRun` row from the *import* side of a bot.
 *
 * `logger().start()` runs inside `runX()`, i.e. after the entrypoint guard, so
 * a module that dies on import (bad env, missing dependency, a broken top-level
 * statement) leaves no trace whatsoever — which is exactly how all six bots sat
 * there as silent no-ops while exiting 0.
 *
 * `AgentRun` has no status column and the schema is frozen, so state is encoded
 * in the two nullable fields:
 *   finishedAt === null && notes === "BOOT" → imported, never even started
 *   finishedAt !== null                      → started, and closed (see counters)
 *
 * `start()` retires this row the moment a run actually begins, and the scheduler
 * retires all eight once it is up (it imports them deliberately, so a surviving
 * open row means an import died before the scheduler ever got there).
 */
const boots = new Map<string, Promise<string | null>>();
// The scheduler imports all eight bots, so every `boot()` fires at once. Issuing
// them in parallel exhausted the connection pool before the crons had even
// started; one chain keeps the boot trace cheap and ordered.
let bootChain: Promise<unknown> = Promise.resolve();

/**
 * This process's start, fixed at import time — before any boot row exists.
 * It is the fence between "rows this process wrote" and "rows a dead
 * predecessor wrote": only the second kind is safe to sweep.
 */
const processStartedAt = new Date();

export function boot(bot: string): void {
  // The insert promise is kept *unsettled*: `.catch(() => null)` here would
  // turn a failed insert into "nothing to retire", which is how a real failure
  // would read as success. `bootChain` carries its own recovery instead, so the
  // chain survives a rejection without hiding it.
  const attempt = bootChain.then(() => db.agentRun.create({ data: { bot, notes: "BOOT" } }));
  bootChain = attempt.then(
    () => undefined,
    () => undefined,
  );
  boots.set(bot, attempt.then((created) => created.id));
}

type RetireOutcome = { bot: string; retired: boolean; error: Error | null };

/**
 * Close the import-time row for `bot`, if it is still waiting.
 *
 * Never throws: `logger().start()` calls this on every run, and a bookkeeping
 * failure must not stop the bot from working. It reports instead, so the
 * scheduler-wide pass can count a shortfall rather than guess at one.
 */
async function retireBoot(bot: string): Promise<RetireOutcome> {
  const pending = boots.get(bot);
  if (!pending) return { bot, retired: false, error: null };
  // Delete first: a second retirement must not close the same row twice.
  boots.delete(bot);
  try {
    const id = await pending;
    if (!id) return { bot, retired: false, error: new Error("boot row was never written") };
    await db.agentRun.update({
      where: { id },
      data: { finishedAt: new Date(), notes: "imported" },
    });
    return { bot, retired: true, error: null };
  } catch (error) {
    return {
      bot,
      retired: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

export type BootRetirement = {
  tried: number;
  retired: number;
  /** Bots whose import-time row is still open — a shortfall worth an alarm. */
  failed: string[];
  /** Rows swept from a predecessor that died before it could retire them. */
  swept: number;
};

/**
 * The scheduler imports every bot on purpose, so their import-time rows are not
 * runs. Called once the scheduler is up: by then every import has succeeded, or
 * this code would never have been reached — which is precisely the signal the
 * open rows are for.
 *
 * Two passes, because they catch different failures:
 *
 *   1. LIVE ROWS — the promises this process is holding. The row id is known
 *      and the insert is awaited first, so nothing else can race for it.
 *      All-settled, not all: one rejected insert must not abort the other
 *      seven at boot, the one moment there is no second chance.
 *
 *   2. DEAD PREDECESSORS — rows written by a process that was SIGKILLed
 *      between its insert and this function (`docker kill`, OOM, host reset).
 *      There is no promise for those in this process, so pass 1 cannot see
 *      them; only a sweep can. Without it every crash leaks up to eight open
 *      RUNNING rows for ever, and the "an open row means the import died"
 *      signal drowns in debris within a week.
 */
export async function retireAllBoots(): Promise<BootRetirement> {
  const bots = [...boots.keys()];

  const settled = await Promise.allSettled(bots.map((bot) => retireBoot(bot)));
  const outcomes: RetireOutcome[] = settled.map((result, index) =>
    result.status === "fulfilled"
      ? result.value
      : { bot: bots[index], retired: false, error: result.reason as Error },
  );

  const retired = outcomes.filter((outcome) => outcome.retired).length;
  const failed = outcomes.filter((outcome) => !outcome.retired);

  // Loud on purpose. "retired 8/8" is the only shape the happy path prints;
  // anything else is an open row on a process that is meant to be up, i.e. the
  // signal this whole mechanism exists to produce.
  if (failed.length > 0) {
    console.error(
      `[boot] ALARM: retired ${retired}/${bots.length} import-time rows — ` +
        `${failed.length} left OPEN (${failed.map((outcome) => outcome.bot).join(", ")}).`,
    );
    for (const outcome of failed) {
      if (outcome.error) console.error(`[boot]   ${outcome.bot}: ${outcome.error.message}`);
    }
  }

  const swept = await sweepStaleBoots();

  return { tried: bots.length, retired, failed: failed.map((outcome) => outcome.bot), swept };
}

/**
 * Pass 2: close boot rows written before this process started.
 *
 * A distinct `notes` marker, because a swept row was *not* retired: it is the
 * debris of a crash, and it should stay recognisable as such.
 */
async function sweepStaleBoots(): Promise<number> {
  try {
    const { count } = await db.agentRun.updateMany({
      where: { notes: "BOOT", finishedAt: null, startedAt: { lt: processStartedAt } },
      data: { finishedAt: new Date(), notes: "boot-swept" },
    });
    if (count > 0) {
      console.error(
        `[boot] swept ${count} boot row(s) left open by a previous process ` +
          `(killed between insert and retire). Open rows are meaningful again.`,
      );
    }
    return count;
  } catch (error) {
    // A failed sweep must not fail the boot: retirement above already stands.
    console.error(`[boot] sweep of stale boot rows failed: ${(error as Error).message}`);
    return 0;
  }
}

