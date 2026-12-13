import cron from "node-cron";
import { killed } from "./lib/env.js";
import { shutdown } from "./lib/db.js";
import { retireAllBoots } from "./lib/log.js";
import { closeBrowser } from "./lib/browser.js";
import { runScout } from "./bots/scout.js";
import { runWriter } from "./bots/writer.js";
import { runPseo } from "./bots/pseo.js";
import { runIndexer } from "./bots/indexer.js";
import { runMerchant } from "./bots/merchant.js";
import { runCloser } from "./bots/closer.js";
import { runWarden } from "./bots/warden.js";
import { runAmplifier } from "./bots/amplifier.js";
import { runMirror } from "./bots/mirror.js";

/**
 * The scheduler. This is why the workers live on a VPS: Vercel Hobby gives you
 * two cron jobs a day and 60-second functions, and a Playwright crawl needs
 * neither of those limits. One long-lived process, eight crons, one browser.
 */

const running = new Set<string>();

function guard(name: string, job: () => Promise<void>) {
  return async () => {
    if (killed()) {
      console.log(`[${name}] kill switch on`);
      return;
    }
    if (running.has(name)) {
      console.log(`[${name}] still running — skip`);
      return;
    }
    running.add(name);
    const started = Date.now();
    try {
      await job();
      console.log(`[${name}] ok in ${Math.round((Date.now() - started) / 1000)}s`);
    } catch (error) {
      console.error(`[${name}] failed`, error);
    } finally {
      running.delete(name);
    }
  };
}

// Discovery every 20 minutes; the writer drains every 5.
cron.schedule("*/20 * * * *", guard("scout", runScout));
cron.schedule("*/5 * * * *", guard("writer", runWriter));

// Page factory once a night, after the catalogue has settled.
cron.schedule("15 3 * * *", guard("pseo", runPseo));

// Indexing hourly at :40, feed every 6h, money every hour at :10.
cron.schedule("40 * * * *", guard("indexer", runIndexer));
cron.schedule("0 */6 * * *", guard("merchant", runMerchant));
cron.schedule("10 * * * *", guard("closer", runCloser));

// ══════════════════════════════════════════════════════════════════════════════
// BOT 7 — WARDEN (Catalog truth + price guard)
// Every 4 hours, re-check ~300 live products for stock/price changes
// Run BEFORE merchant feed goes live (gates it)
// ══════════════════════════════════════════════════════════════════════════════
cron.schedule("0 */4 * * *", guard("warden", runWarden));

// ══════════════════════════════════════════════════════════════════════════════
// BOT 8 — AMPLIFIER (Social proof + visual distribution)
// Hourly: request reviews from DELIVERED+7 orders, generate Pinterest pins
// ══════════════════════════════════════════════════════════════════════════════
cron.schedule("15 * * * *", guard("amplifier", runAmplifier));

// ══════════════════════════════════════════════════════════════════════════════
// BOT 9 — MIRROR (image custody)
// Hourly at :25, off the quarter-hour so it never competes with amplifier.
// Moves hot-linked product photos onto our own Cloudinary account so a change
// at Coach's CDN cannot blank the storefront.
// ══════════════════════════════════════════════════════════════════════════════
cron.schedule("25 * * * *", guard("mirror", runMirror));

console.log("coach workers up — 8 crons armed");

// The scheduler imports all eight bots, so their import-time AgentRun rows are
// not runs. Retire them here: had an import thrown, this line would never be
// reached and the open row would be the only evidence of it.
//
// The call retires the rows *this* process opened and then sweeps rows a dead
// predecessor left behind. A shortfall prints its own `[boot] ALARM` line
// inside `retireAllBoots`, so this summary is the calm version of the same fact.
void retireAllBoots()
  .then(({ tried, retired, failed, swept }) => {
    console.log(
      `retired ${retired}/${tried} import-time boot rows` +
        (swept > 0 ? `, swept ${swept} stale row(s)` : "") +
        (failed.length > 0 ? ` — ${failed.length} FAILED (${failed.join(", ")}), see [boot] alarms` : ""),
    );
  })
  .catch((error) => console.error("boot retirement failed", error));

if (killed()) console.log("BOT_KILL_SWITCH=1 — crons will no-op until restarted");

async function bye(signal: string) {
  console.log(`${signal} — shutting down`);
  await closeBrowser().catch(() => undefined);
  await shutdown().catch(() => undefined);
  process.exit(0);
}

process.on("SIGINT", () => void bye("SIGINT"));
process.on("SIGTERM", () => void bye("SIGTERM"));
process.on("unhandledRejection", (reason) => console.error("unhandledRejection", reason));
