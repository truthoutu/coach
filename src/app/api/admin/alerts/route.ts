import { NextResponse } from "next/server";
import { prisma, hasDatabase } from "@/lib/prisma";
import { adminGuard } from "@/lib/agentAuth";

/**
 * The admin's window into Warden (bot 7).
 *
 * Warden writes a `BotAlert` whenever a product's stock flips, its price drifts
 * more than 3% from source, a source image 404s, or a market price breaks the
 * 20% guard. Unread rows are surfaced here; the dashboard clears them with PATCH.
 */
export const dynamic = "force-dynamic";

/** Enough to triage a night of runs without paginating. */
const TAKE = 100;

export async function GET(request: Request) {
  const denied = adminGuard(request);
  if (denied) return denied;
  if (!hasDatabase()) {
    return NextResponse.json({ alerts: [], summary: [], unreadCount: 0 });
  }

  try {
    const [alerts, summary] = await Promise.all([
      prisma.botAlert.findMany({
        where: { readByAdmin: false },
        orderBy: { createdAt: "desc" },
        take: TAKE,
      }),
      prisma.botAlert.groupBy({
        by: ["type"],
        where: { readByAdmin: false },
        _count: { _all: true },
      }),
    ]);

    return NextResponse.json({ alerts, summary, unreadCount: alerts.length });
  } catch (error) {
    console.error("bot alerts read failed:", error);
    return NextResponse.json({ error: "Failed to fetch alerts" }, { status: 500 });
  }
}

/** PATCH /api/admin/alerts — body: `{ alertIds: string[] }`. */
export async function PATCH(request: Request) {
  const denied = adminGuard(request);
  if (denied) return denied;

  try {
    const body = await request.json();
    const alertIds = Array.isArray(body?.alertIds) ? body.alertIds.map(String) : [];

    if (alertIds.length === 0) {
      return NextResponse.json({ error: "alertIds[] is required" }, { status: 400 });
    }
    if (!hasDatabase()) {
      return NextResponse.json({ updated: 0 }, { status: 202 });
    }

    const result = await prisma.botAlert.updateMany({
      where: { id: { in: alertIds } },
      data: { readByAdmin: true },
    });

    return NextResponse.json({
      updated: result.count,
      message: `Marked ${result.count} alerts as read`,
    });
  } catch (error) {
    console.error("bot alerts update failed:", error);
    return NextResponse.json({ error: "Failed to update alerts" }, { status: 500 });
  }
}
