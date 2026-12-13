import { NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { clientKey, rateLimit } from "@/lib/push/rate-limit";

/**
 * Node.js runtime: this writes to Postgres through Prisma, which cannot run on
 * Edge. Pinned explicitly so a future runtime change cannot break registration.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Browser self-registration for web push.
 *
 * A visitor has no account here, so this endpoint cannot require a session: the
 * browser presents the Firebase Installation ID it just received from FCM, and
 * that id is the only credential either side has. It is therefore treated as a
 * bearer value — never returned by any listing endpoint, never logged.
 *
 * What an anonymous caller *can* do is bounded: create or refresh the single row
 * keyed by their own FID, and disable it. They cannot read anyone else's row,
 * and they cannot send anything (that lives behind `/api/admin/push`).
 */

const FID_PATTERN = /^[A-Za-z0-9_:.-]{8,2048}$/;
const KNOWN_TOPICS = new Set(["orders", "drops", "editorial", "admin-orders"]);

/**
 * Topics a browser may subscribe itself to.
 *
 * `admin-orders` is accepted here so an operator device can be enrolled, but it
 * is never granted by default — see `broadcast()`. Keeping it in this set is
 * what makes the topic reachable at all; before, it existed only in the send
 * path, so no device could ever legitimately subscribe and the only rows that
 * matched were the accidental ones.
 */
const SELF_SERVICE_TOPICS = KNOWN_TOPICS;

/** 20 registrations per minute per address: generous for a human, not a loop. */
const LIMIT = 20;
const WINDOW_MS = 60_000;

interface RegistrationBody {
  fid?: unknown;
  email?: unknown;
  locale?: unknown;
  timezone?: unknown;
  topics?: unknown;
  allTopics?: unknown;
  userAgent?: unknown;
}

function readFid(body: RegistrationBody): string | null {
  const fid = typeof body.fid === "string" ? body.fid.trim() : "";
  return FID_PATTERN.test(fid) ? fid : null;
}

function readEmail(input: unknown): string | null {
  const email = typeof input === "string" ? input.trim().toLowerCase() : "";
  if (!email) return null;
  // Deliberately loose: the strict check belongs at checkout, and rejecting a
  // valid address here would silently drop the push link instead of the email.
  return email.includes("@") && email.length <= 254 ? email : null;
}

function readTopics(input: unknown): string[] | null {
  if (input === undefined) return null;
  if (!Array.isArray(input)) return [];
  return input
    .filter((topic): topic is string => typeof topic === "string")
    .map((topic) => topic.trim().toLowerCase())
    .filter((topic) => KNOWN_TOPICS.has(topic))
    .slice(0, KNOWN_TOPICS.size);
}

function readString(input: unknown, max: number): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/** Coarse device class — enough to show "iPhone" vs "Desktop" in the admin list. */
function platformOf(userAgent: string | null): string | null {
  if (!userAgent) return null;
  if (/iPad|Tablet/i.test(userAgent)) return "tablet";
  if (/Mobi|Android|iPhone/i.test(userAgent)) return "mobile";
  return "desktop";
}

export async function POST(request: Request) {
  const limit = rateLimit(`push-register:${clientKey(request)}`, LIMIT, WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many registration attempts. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as RegistrationBody;
    const fid = readFid(body);
    if (!fid) {
      return NextResponse.json({ error: "a valid Firebase Installation ID is required" }, { status: 400 });
    }

    if (!hasDatabase()) {
      // Without a database the browser is registered with FCM but the server
      // cannot remember it. Saying so is better than a cheerful 200 that makes
      // the next test send look broken.
      return NextResponse.json(
        { error: "Push storage is not configured (DATABASE_URL is missing).", stored: false },
        { status: 503 },
      );
    }

    const headerAgent = readString(request.headers.get("user-agent"), 400);
    const userAgent = readString(body.userAgent, 400) ?? headerAgent;
    const email = readEmail(body.email);
    const topics = readTopics(body.topics);
    const locale = readString(body.locale, 24);
    const timezone = readString(body.timezone, 64);

    const existing = await prisma.pushInstallation.findUnique({
      where: { fid },
      select: { id: true },
    });

    // An explicit `topics` array is a choice, and a choice is always narrow:
    // sending `[]` means "I unchecked everything", which must not fall back to
    // the receive-all default. Omitting the field means "no opinion yet".
    const allTopics = topics === null;

    const record = await prisma.pushInstallation.upsert({
      where: { fid },
      create: {
        fid,
        email,
        userAgent,
        platform: platformOf(userAgent),
        locale,
        timezone,
        topics: topics ?? [],
        allTopics,
        enabled: true,
      },
      update: {
        // Re-registering is also a "still using this browser" signal, so the
        // row is revived even if a delivery failure had disabled it.
        enabled: true,
        lastSeenAt: new Date(),
        failureCount: 0,
        lastError: null,
        userAgent,
        platform: platformOf(userAgent),
        ...(email ? { email } : {}),
        ...(locale ? { locale } : {}),
        ...(timezone ? { timezone } : {}),
        ...(topics ? { topics } : {}),
        ...(topics ? { allTopics } : {}),
      },
      select: { id: true, enabled: true, topics: true, allTopics: true },
    });

    return NextResponse.json(
      {
        ok: true,
        id: record.id,
        created: !existing,
        enabled: record.enabled,
        topics: record.topics,
        allTopics: record.allTopics,
      },
      { status: existing ? 200 : 201 },
    );
  } catch (error) {
    console.error("push registration failed:", error);
    return NextResponse.json({ error: "Failed to save this browser" }, { status: 500 });
  }
}

/**
 * What this browser's own row currently says — used to render the toggle in the
 * right state after a reload. Returns no email and no user id.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const fid = searchParams.get("fid")?.trim() ?? "";
  if (!FID_PATTERN.test(fid)) {
    return NextResponse.json({ error: "a valid Firebase Installation ID is required" }, { status: 400 });
  }
  if (!hasDatabase()) return NextResponse.json({ registered: false, reason: "no-database" });

  try {
    const record = await prisma.pushInstallation.findUnique({
      where: { fid },
      select: { enabled: true, topics: true, allTopics: true, createdAt: true, lastSeenAt: true },
    });
    return NextResponse.json({
      registered: Boolean(record),
      enabled: record?.enabled ?? false,
      topics: record?.topics ?? [],
      allTopics: record?.allTopics ?? true,
      createdAt: record?.createdAt ?? null,
      lastSeenAt: record?.lastSeenAt ?? null,
    });
  } catch (error) {
    console.error("push status read failed:", error);
    return NextResponse.json({ error: "Failed to read this browser" }, { status: 500 });
  }
}

/**
 * Unregister.
 *
 * The row is kept and flipped to `enabled: false` rather than deleted: the
 * admin console's install count and the delivery log should not lose history
 * because someone turned notifications off.
 */
export async function DELETE(request: Request) {
  const limit = rateLimit(`push-unregister:${clientKey(request)}`, LIMIT, WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as RegistrationBody;
    const fid = readFid(body);
    if (!fid) {
      return NextResponse.json({ error: "a valid Firebase Installation ID is required" }, { status: 400 });
    }
    if (!hasDatabase()) return NextResponse.json({ ok: true, updated: 0 });

    const result = await prisma.pushInstallation.updateMany({
      where: { fid },
      data: { enabled: false, lastSeenAt: new Date() },
    });

    return NextResponse.json({ ok: true, updated: result.count });
  } catch (error) {
    console.error("push unregister failed:", error);
    return NextResponse.json({ error: "Failed to update this browser" }, { status: 500 });
  }
}

