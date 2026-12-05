import { NextResponse } from "next/server";
import { BotType, BotRunStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { BOT_REGISTRY, getBot } from "@/lib/bots/registry";
import { runBot } from "@/lib/bots/jobs";

export async function GET() {
  const settings = await prisma.botSetting.findMany();
  const runs = await prisma.botRun.findMany({
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  return NextResponse.json({
    bots: BOT_REGISTRY.map((bot) => ({
      ...bot,
      setting: settings.find((setting) => setting.type === bot.type) ?? null,
    })),
    runs,
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const type = String(body.type || "") as BotType;
  const bot = getBot(type);

  if (!bot) {
    return NextResponse.json({ error: "Unknown bot type" }, { status: 400 });
  }

  const run = await prisma.botRun.create({
    data: {
      type,
      status: BotRunStatus.QUEUED,
      trigger: body.trigger === "schedule" ? "schedule" : "manual",
      summary: `${bot.name} queued for execution`,
    },
  });

  if (body.execute === true) {
    await runBot(run.id, type, { dryRun: body.dryRun !== false, sourceUrl: body.sourceUrl });
  }

  const current = body.execute === true ? await prisma.botRun.findUnique({ where: { id: run.id } }) : run;
  return NextResponse.json({ run: current, message: body.execute === true ? `${bot.name} executed` : `${bot.name} queued` }, { status: body.execute === true ? 200 : 202 });
}
