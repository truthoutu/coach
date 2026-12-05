import { pathToFileURL } from "node:url";

/** Concurrency without a dependency: N runners pulling from one cursor. */
export async function limit<T>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      await fn(items[index], index);
    }
  });
  await Promise.all(runners);
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** UTC midnight today — every "per day" budget is measured from here. */
export function startOfToday(): Date {
  const now = new Date();
  now.setUTCHours(0, 0, 0, 0);
  return now;
}

/**
 * "Am I the entry script?" — used at the bottom of every bot to decide whether
 * to self-start.
 *
 * `import.meta.url === pathToFileURL(argv[1]).href` only works *inside* the
 * module that is being run: a helper has its own `import.meta.url`, so
 * comparing it to argv[1] is always false and every bot becomes a silent no-op
 * (exit 0, no output). So we compare argv[1] to the module that actually
 * called us, read from the first stack frame below this function.
 */
export function isMain(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;

  let entryHref: string;
  try {
    entryHref = pathToFileURL(entry).href;
  } catch {
    return false;
  }

  if (import.meta.url === entryHref) return true;

  const caller = callerFile();
  if (!caller) return false;
  try {
    // Under tsx/node the frame is an absolute path; in some loaders it is
    // already a file:// URL. Normalise both.
    return (caller.startsWith("file:") ? caller : pathToFileURL(caller).href) === entryHref;
  } catch {
    return false;
  }
}

/** Absolute path of the module that called `isMain` — stack frame #0. */
function callerFile(): string | null {
  const holder: { stack?: unknown } = {};
  const previous = Error.prepareStackTrace;
  try {
    Error.prepareStackTrace = (_error, frames) => frames as unknown as string;
    Error.captureStackTrace(holder, isMain);
    const frames = holder.stack as NodeJS.CallSite[] | undefined;
    return frames?.[0]?.getFileName?.() ?? null;
  } catch {
    return null;
  } finally {
    Error.prepareStackTrace = previous;
  }
}

