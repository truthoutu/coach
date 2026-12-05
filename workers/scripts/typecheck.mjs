#!/usr/bin/env node
/**
 * `npm run typecheck` — the workers type gate, with a documented exclude list.
 *
 * A bare `tsc -p tsconfig.json` in this directory reports 27 errors and always
 * has. A constant 27 is alarm fatigue: nobody notices error 28. So the 27 are
 * declared here, per file, with a count, and anything else fails the gate.
 *
 * Why these two files are excluded (see TYPECHECK.md for the long version):
 * warden.ts and amplifier.ts were written against the bots-7/8 schema
 * (PinterestPin, BotAlert, StockCheck, Product.stockCheckFails, Review.orderId)
 * that was never added to this project's frozen schema. They are not
 * type-level typos — the tables do not exist.
 *
 * The counts are asserted in both directions:
 *   - more errors than declared  → FAIL  (the debt grew)
 *   - fewer errors than declared → WARN  (the debt shrank; lower the number)
 *
 * Both directions matter: a silent drift is how "30 errors" became background
 * noise in the first place.
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const workersRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** file (relative to workers/) → number of known tsc errors in it. */
const KNOWN = new Map([
  ["bots/amplifier.ts", 15],
  ["bots/warden.ts", 12],
]);

/** `bots/warden.ts(106,14): error TS2339: Property 'botAlert' does not exist…` */
const DIAGNOSTIC = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

let tscPath;
try {
  tscPath = createRequire(import.meta.url).resolve("typescript/bin/tsc");
} catch {
  console.error("typecheck: cannot resolve typescript. Run `npm install` in workers/ first.");
  process.exit(2);
}

let raw = "";
try {
  raw = execFileSync(process.execPath, [tscPath, "--noEmit", "-p", "tsconfig.json"], {
    cwd: workersRoot,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
} catch (error) {
  // tsc exits non-zero as soon as there is one diagnostic. Its report is still
  // the thing we want, so collect it rather than treating the exit as fatal.
  raw = `${error.stdout ?? ""}${error.stderr ?? ""}`;
  if (!raw.trim()) {
    console.error("typecheck: tsc produced no output.", error.message);
    process.exit(2);
  }
}

const counts = new Map();
const unexpected = [];

for (const line of raw.split(/\r?\n/)) {
  const match = line.match(DIAGNOSTIC);
  if (!match) continue;
  const file = relative(workersRoot, resolve(workersRoot, match[1])).split("\\").join("/");
  counts.set(file, (counts.get(file) ?? 0) + 1);
  if (!KNOWN.has(file)) unexpected.push(line.trim());
}

const totalKnown = [...KNOWN].reduce((sum, [, declared]) => sum + declared, 0);
const seenKnown = [...counts].filter(([file]) => KNOWN.has(file)).reduce((sum, [, n]) => sum + n, 0);

console.log(
  `typecheck: ${seenKnown} known error(s) in ${KNOWN.size} excluded file(s), ` +
    `${unexpected.length} unexpected`,
);
for (const [file, declared] of KNOWN) {
  const actual = counts.get(file) ?? 0;
  const mark = actual === declared ? "" : actual > declared ? "  ← GREW" : "  ← shrank";
  console.log(`  ${file.padEnd(20)} ${String(actual).padStart(3)}  (declared ${declared})${mark}`);
}

let failed = false;

if (unexpected.length > 0) {
  failed = true;
  console.error(`\nFAIL: ${unexpected.length} error(s) outside the documented exclude list:`);
  for (const line of unexpected) console.error(`  ${line}`);
}

for (const [file, declared] of KNOWN) {
  const actual = counts.get(file) ?? 0;
  if (actual > declared) {
    failed = true;
    console.error(`\nFAIL: ${file} has ${actual} error(s), ${declared} declared. The excluded debt grew.`);
  } else if (actual < declared) {
    console.warn(
      `\nnote: ${file} has ${actual} error(s), ${declared} declared. ` +
        `Lower the number in scripts/typecheck.mjs so the count stays meaningful.`,
    );
  }
}

if (failed) process.exit(1);

console.log(`typecheck: ok — nothing outside the exclude list (${totalKnown} known by declaration).`);
