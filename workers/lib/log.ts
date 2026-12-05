import { db } from "./db.js";

export type Counters = { created: number; updated: number; skipped: number; errors: number };

/**
 * Every bot opens one of these. It writes an `AgentRun` row on start and closes
 * it on finish, so `/admin/agents` always shows the truth even when a bot dies
 * halfway through.
 */
export function logger(bot: string) {
  const counters: Counters = { created: 0, updated: 0, skipped: 0, errors: 0 };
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
      await retireBoot(bot);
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
          data: { ...counters, finishedAt: new Date(), notes: notes?.slice(0, 2000) ?? null },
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

export function boot(bot: string): void {
  const row = bootChain
    .then(() => db.agentRun.create({ data: { bot, notes: "BOOT" } }))
    .then((created) => created.id)
    .catch(() => null);
  bootChain = row;
  boots.set(bot, row);
}

/** Close the import-time row for `bot`, if it is still waiting. */
async function retireBoot(bot: string): Promise<void> {
  const pending = boots.get(bot);
  if (!pending) return;
  boots.delete(bot);
  const id = await pending.catch(() => null);
  if (!id) return;
  await db.agentRun
    .update({ where: { id }, data: { finishedAt: new Date(), notes: "imported" } })
    .catch(() => undefined);
}

/**
 * The scheduler imports every bot on purpose, so their import-time rows are not
 * runs. Called once the scheduler is up: by then every import has succeeded, or
 * this code would never have been reached — which is precisely the signal the
 * open rows are for.
 */
export async function retireAllBoots(): Promise<{ tried: number; retired: number }> {
  const pending = [...boots.keys()];
  const results = await Promise.all(pending.map((bot) => boots.get(bot) ?? null));
  await Promise.all(pending.map(retireBoot));
  return { tried: pending.length, retired: results.filter((id) => id !== null).length };
}
