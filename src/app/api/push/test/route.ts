import { NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { clientKey, rateLimit } from "@/lib/push/rate-limit";
import { notifyFid, pushConfigured } from "@/lib/push/messaging";
import { SERVICE_WORKER_PATH } from "@/lib/firebase/config";

/**
 * Node.js runtime, not Edge: `firebase-admin` sends over Node's `https` and
 * signs with the `crypto` module, neither of which exists on Edge.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "Send a test to this device."
 *
 * The caller names its own installation and nothing else, so this cannot be used
 * to reach anyone else: the worst a loop can do is spam the browser that asked.
 * That is still worth a limiter, hence three per five minutes.
 */
const LIMIT = 3;
const WINDOW_MS = 5 * 60_000;

export async function POST(request: Request) {
  if (!pushConfigured()) {
    return NextResponse.json(
      { error: "Firebase Admin credentials are not configured, so nothing can be sent." },
      { status: 503 },
    );
  }
  if (!hasDatabase()) {
    return NextResponse.json({ error: "Push storage is not configured." }, { status: 503 });
  }

  const limit = rateLimit(`push-test:${clientKey(request)}`, LIMIT, WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many test notifications. Try again in a few minutes." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { fid?: unknown };
    const fid = typeof body.fid === "string" ? body.fid.trim() : "";
    if (!fid) return NextResponse.json({ error: "A device is required." }, { status: 400 });

    // Only a browser this server already knows can be tested: an arbitrary FID
    // from an anonymous caller is not a recipient list.
    const known = await prisma.pushInstallation.findUnique({
      where: { fid },
      select: { enabled: true },
    });
    if (!known) {
      return NextResponse.json(
        { error: "This browser is not registered for notifications yet." },
        { status: 404 },
      );
    }
    if (!known.enabled) {
      return NextResponse.json(
        { error: "This browser has notifications turned off." },
        { status: 409 },
      );
    }

    const result = await notifyFid(fid, {
      title: "COACH test notification",
      body: "If you can see this, web push is working on this browser.",
      url: "/",
      kind: "TEST",
      tag: `test:${Date.now()}`,
      icon: "/icon.svg",
    });

    return NextResponse.json({ result, serviceWorker: SERVICE_WORKER_PATH });
  } catch (error) {
    console.error("push test failed:", error);
    return NextResponse.json({ error: "The test notification failed." }, { status: 500 });
  }
}
