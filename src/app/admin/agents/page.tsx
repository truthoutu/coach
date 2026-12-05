import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { prisma, hasDatabase } from "@/lib/prisma";

/**
 * Agent control room. Deliberately dumb: no client JS, no charts.
 * The question it answers at 3am is "which robot broke, and when".
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Agents",
  robots: { index: false, follow: false },
};

const BOTS = [
  { key: "scout", job: "Discovers new Coach product URLs → ScrapeQueue", cadence: "every 20 min" },
  { key: "writer", job: "Drains the queue: parse → price gate → Cloudinary → DRAFT", cadence: "every 5 min" },
  { key: "pseo", job: "Builds long-tail LandingPage rows from live products", cadence: "03:15 daily" },
  { key: "indexer", job: "IndexNow + Google Indexing ping for changed URLs", cadence: "hourly :40" },
  { key: "merchant", job: "Pushes LIVE products into Google Merchant Center", cadence: "every 6h" },
  { key: "closer", job: "Cart recovery, price-drop alerts, review requests", cadence: "hourly :10" },
];

function ago(date: Date | null): string {
  if (!date) return "never";
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export default async function AgentsPage() {
  if (!hasDatabase()) {
    return <main className="p-10 text-sm">No DATABASE_URL configured.</main>;
  }

  const [runs, queue, drafts, pages] = await Promise.all([
    prisma.agentRun.findMany({ orderBy: { startedAt: "desc" }, take: 40 }).catch(() => []),
    prisma.scrapeQueue
      .groupBy({ by: ["status"], _count: { _all: true } })
      .catch(() => [] as { status: string; _count: { _all: number } }[]),
    prisma.product.count({ where: { status: "DRAFT" } }).catch(() => 0),
    prisma.landingPage.count({ where: { status: "LIVE" } }).catch(() => 0),
  ]);

  const queueByStatus = new Map(queue.map((row) => [row.status, row._count._all]));
  const lastRunByBot = new Map<string, (typeof runs)[number]>();
  for (const run of runs) if (!lastRunByBot.has(run.bot)) lastRunByBot.set(run.bot, run);

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Agents</h1>
        <Link href="/admin" className="text-xs uppercase tracking-[0.14em] text-neutral-500">
          ← Admin
        </Link>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: "Drafts", value: drafts },
          { label: "Live pages", value: pages },
          { label: "Queue pending", value: queueByStatus.get("PENDING") ?? 0 },
          { label: "Queue failed", value: queueByStatus.get("FAILED") ?? 0 },
        ].map((stat) => (
          <div key={stat.label} className="border border-neutral-200 p-4">
            <dt className="text-[10.5px] uppercase tracking-[0.14em] text-neutral-500">{stat.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mt-10 text-[11px] uppercase tracking-[0.18em] text-neutral-500">The six</h2>
      <table className="mt-3 w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-left text-[10.5px] uppercase tracking-[0.14em] text-neutral-500">
            <th className="py-2">Agent</th>
            <th className="py-2">Job</th>
            <th className="py-2">Cadence</th>
            <th className="py-2">Last run</th>
            <th className="py-2 text-right">made</th>
            <th className="py-2 text-right">errors</th>
          </tr>
        </thead>
        <tbody>
          {BOTS.map((bot) => {
            const run = lastRunByBot.get(bot.key);
            return (
              <tr key={bot.key} className="border-b border-neutral-100 align-top">
                <td className="py-2 font-medium">{bot.key}</td>
                <td className="py-2 text-neutral-600">{bot.job}</td>
                <td className="py-2 text-neutral-500">{bot.cadence}</td>
                <td className="py-2 text-neutral-500">{ago(run?.startedAt ?? null)}</td>
                <td className="py-2 text-right tabular-nums">{run?.created ?? 0}</td>
                <td
                  className={`py-2 text-right tabular-nums ${run && run.errors > 0 ? "text-red-600" : ""}`}
                >
                  {run?.errors ?? 0}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <h2 className="mt-10 text-[11px] uppercase tracking-[0.18em] text-neutral-500">Recent runs</h2>
      <ul className="mt-3 divide-y divide-neutral-100 text-sm">
        {runs.length === 0 ? (
          <li className="py-3 text-neutral-500">
            No runs yet. Start the worker on the VPS and this fills in.
          </li>
        ) : (
          runs.map((run) => (
            <li key={run.id} className="flex flex-wrap gap-x-4 gap-y-1 py-2">
              <span className="w-24 font-medium">{run.bot}</span>
              <span className="w-40 text-neutral-500">{run.startedAt.toISOString().slice(0, 16).replace("T", " ")}</span>
              <span className="text-neutral-600">
                +{run.created} new · {run.updated} upd · {run.skipped} skip ·{" "}
                <span className={run.errors > 0 ? "text-red-600" : ""}>{run.errors} err</span>
              </span>
              {run.notes ? <span className="w-full text-neutral-500">{run.notes}</span> : null}
            </li>
          ))
        )}
      </ul>
    </main>
  );
}
