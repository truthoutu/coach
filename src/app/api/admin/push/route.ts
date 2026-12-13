import { NextResponse } from "next/server";
import { writeGuard } from "@/lib/agentAuth";
import { missingFirebaseWebConfig } from "@/lib/firebase/config";
import { hasDatabase, prisma } from "@/lib/prisma";

import { clientKey, rateLimit } from "@/lib/push/rate-limit";
import {
  audienceSummary,
  broadcast,
  notifyEmail,
  notifyFid,
  notifyFids,
  pushConfiguration,
  type PushPayload,
} from "@/lib/push/messaging";

/**
 * Firebase Admin talks to FCM over Node APIs (`https`, the crypto module) and
 * Prisma needs Node too, so this handler is pinned to the Node.js runtime — it
 * must never be moved to Edge, where neither package can run.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin push console: read the audience, then send to it.
 *
 * `src/proxy.ts` already gates `/api/admin/*` behind the store Basic password,
 * and `writeGuard` re-checks the same credential here (the handler cannot see
 * the proxy's decision). Both are required before a single message leaves the
 * server — an anonymous visitor has no path to this route.
 *
 * `writeGuard` (rather than `adminGuard`) is deliberate: `adminGuard` wants an
 * `x-admin-key` header that no browser in this app sends, so a browser-only
 * console using it would 401 exactly like `/api/admin/alerts` does today.
 */

const TITLE_MAX = 120;
const BODY_MAX = 500;

/** 20 sends per minute per address — a human composing, not a loop. */
const SEND_LIMIT = 20;
const SEND_WINDOW_MS = 60_000;

interface SendBody {
  title?: unknown;
  body?: unknown;
  url?: unknown;
  audience?: unknown;
  email?: unknown;
  /** Installation row ids chosen in the console; never raw FIDs. */
  ids?: unknown;
  topic?: unknown;
}

function text(input: unknown, max: number): string {
  return typeof input === "string" ? input.trim().slice(0, max) : "";
}

/** Only same-origin paths: FCM's `fcmOptions.link` and the SW both expect one. */
function destination(input: unknown): string | undefined {
  const value = text(input, 300);
  if (!value) return undefined;
  if (!value.startsWith("/") || value.startsWith("//")) return undefined;
  return value;
}

export async function GET(request: Request) {
  const denied = writeGuard(request);
  if (denied) return denied;

  const config = pushConfiguration();
  // Browser half: whether the opt-in can even appear on the storefront.
  const missing = missingFirebaseWebConfig();
  const web = { configured: missing.length === 0, missing };

  if (!hasDatabase()) {
    return NextResponse.json({
      configured: config.configured,
      config,
      web,
      database: false,
      summary: null,
      recent: [],
      installations: [],
    });
  }

  try {
    const [summary, recent, installations] = await Promise.all([
      audienceSummary(),
      prisma.pushNotification.findMany({ orderBy: { createdAt: "desc" }, take: 15 }),
      prisma.pushInstallation.findMany({
        orderBy: { lastSeenAt: "desc" },
        take: 25,
        select: {
          id: true,
          fid: true,
          email: true,
          platform: true,
          locale: true,
          topics: true,
          allTopics: true,
          enabled: true,
          lastError: true,
          failureCount: true,
          lastSeenAt: true,
          createdAt: true,
        },
      }),
    ]);

    return NextResponse.json({
      configured: config.configured,
      config,
      web,
      database: true,
      summary,
      recent,
      installations: installations.map((row) => ({
        ...row,
        // A FID is a bearer value: show enough to recognise a browser, never
        // enough to reuse one.
        fid: `${row.fid.slice(0, 8)}…`,
      })),
    });
  } catch (error) {
    console.error("push admin read failed:", error);
    return NextResponse.json({ error: "Could not read push state" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = writeGuard(request);
  if (denied) return denied;

  const limit = rateLimit(`push-send:${clientKey(request)}`, SEND_LIMIT, SEND_WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many sends in the last minute." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as SendBody;
    const title = text(body.title, TITLE_MAX);
    const message = text(body.body, BODY_MAX);
    if (!title) return NextResponse.json({ error: "A title is required." }, { status: 400 });
    if (!message) return NextResponse.json({ error: "Message text is required." }, { status: 400 });

    const payload: PushPayload = {
      title,
      body: message,
      url: destination(body.url),
      tag: `admin:${Date.now()}`,
      kind: "ANNOUNCEMENT",
    };

    const audience = text(body.audience, 20) || "all";
    const ids = Array.isArray(body.ids)
      ? body.ids.filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, 500)
      : [];

    /**
     * Translates the console's row ids into FIDs.
     *
     * The console never receives a full FID (it is the value FCM addresses, so
     * it is treated as a secret), which is why the selection travels as row ids
     * and is resolved here — and only for rows that are still enabled.
     */
    const fidsFor = async (installationIds: string[]): Promise<string[]> => {
      if (installationIds.length === 0) return [];
      const rows = await prisma.pushInstallation.findMany({
        where: { id: { in: installationIds }, enabled: true },
        select: { fid: true },
      });
      return rows.map((row) => row.fid);
    };

    if (audience === "one") {
      const [fid] = await fidsFor(ids.slice(0, 1));
      if (!fid) return NextResponse.json({ error: "Select an enabled installation." }, { status: 400 });
      const result = await notifyFid(fid, { ...payload, kind: "TEST", tag: `test:${Date.now()}` });
      return NextResponse.json({ audience, result });
    }

    if (audience === "email") {
      const email = text(body.email, 254);
      if (!email.includes("@")) {
        return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
      }
      const result = await notifyEmail(email, payload);
      return NextResponse.json({ audience, result });
    }

    if (audience === "fids") {
      const fids = await fidsFor(ids);
      if (fids.length === 0) {
        return NextResponse.json(
          { error: "Select at least one enabled installation." },
          { status: 400 },
        );
      }
      const result = await notifyFids(fids, payload);
      return NextResponse.json({ audience, result });
    }

    if (audience !== "all") {
      return NextResponse.json({ error: "Unknown audience." }, { status: 400 });
    }

    const result = await broadcast(payload, { topic: text(body.topic, 32) || undefined });
    return NextResponse.json({ audience, result });
  } catch (error) {
    console.error("push send failed:", error);
    return NextResponse.json({ error: "The send failed." }, { status: 500 });
  }
}
