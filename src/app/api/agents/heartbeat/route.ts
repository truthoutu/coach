import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { agentGuard } from "@/lib/agentAuth";

export const dynamic = "force-dynamic";

/** Workers POST their counters here; /admin/agents reads them back. */
export async function POST(request: Request) {
  const denied = agentGuard(request);
  if (denied) return denied;

  try {
    const body = await request.json();
    const bot = String(body?.bot ?? "").slice(0, 40);
    if (!bot) return NextResponse.json({ error: "bot is required" }, { status: 400 });

    const run = await prisma.agentRun.create({
      data: {
        bot,
        created: Number(body.created) || 0,
        updated: Number(body.updated) || 0,
        skipped: Number(body.skipped) || 0,
        errors: Number(body.errors) || 0,
        notes: body.notes ? String(body.notes).slice(0, 2000) : null,
        finishedAt: new Date(),
      },
    });
    return NextResponse.json(run, { status: 201 });
  } catch (error) {
    console.error("heartbeat failed:", error);
    return NextResponse.json({ error: "Failed to record run" }, { status: 500 });
  }
}

export async function GET() {
  try {
    const runs = await prisma.agentRun.findMany({ orderBy: { startedAt: "desc" }, take: 40 });
    return NextResponse.json(runs);
  } catch (error) {
    console.error("heartbeat read failed:", error);
    return NextResponse.json({ error: "Failed to read runs" }, { status: 500 });
  }
}
