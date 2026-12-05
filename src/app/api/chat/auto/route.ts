import { NextResponse } from "next/server";
import { prisma, hasDatabase } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Tawk.to bridge — first-line reply for the four questions that kill fashion
 * sales: sizing, authenticity, shipping time, stock. Anything else is handed to
 * a human (`handoff: true`) rather than guessed at.
 */

type Rule = { test: RegExp; reply: string };

const RULES: Rule[] = [
  {
    test: /\b(size|sizing|fit|dimension|measure|cm|inch|capacity)\b/i,
    reply:
      "Every listing has exact dimensions in cm and inches. Tell me the style and I'll send them straight away.",
  },
  {
    test: /\b(authentic|authenticity|real|genuine|legit|fake)\b/i,
    reply:
      "Each bag ships with Coach tags, dust bag and serial. We photograph the actual unit before dispatch, so you see the exact bag you're buying.",
  },
  {
    test: /\b(ship|shipping|delivery|deliver|arrive|track|tracking|customs|duty)\b/i,
    reply:
      "Tracked worldwide shipping, 6–12 business days. Your tracking number goes out within 48 hours of payment.",
  },
  {
    test: /\b(stock|available|availability|sold out|in stock)\b/i,
    reply: "Checking live stock now — give me the style name and I'll confirm immediately.",
  },
  {
    test: /\b(price|discount|deal|cheaper|coupon|promo|sale)\b/i,
    reply:
      "Prices are already below retail. Add the bag to your watchlist and we'll email you if it drops.",
  },
  {
    test: /\b(return|refund|exchange)\b/i,
    reply: "30-day returns on unworn bags with tags attached. I can start a return for you right here.",
  },
  {
    test: /\b(pay|payment|bitcoin|zelle|chime|cashapp|card)\b/i,
    reply:
      "We take card, Bitcoin, Zelle, Chime and CashApp. Pick one at checkout and the exact details appear on the confirmation page.",
  },
];

export async function POST(request: Request) {
  let text = "";
  let productId = "";

  try {
    const body = await request.json();
    text = String(body?.message ?? "");
    productId = String(body?.productId ?? "");
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }

  const rule = RULES.find((candidate) => candidate.test.test(text));
  let reply = rule?.reply ?? "Got it — passing this to a human, they'll reply in a few minutes.";
  let handoff = !rule;

  // Live stock beats a canned line whenever we know which product is on screen.
  if (productId && /\b(stock|available|in stock|sold out)\b/i.test(text) && hasDatabase()) {
    try {
      const product = await prisma.product.findUnique({
        where: { id: productId },
        select: { name: true, inventory: true },
      });
      if (product) {
        reply =
          product.inventory > 0
            ? `${product.name} is in stock (${product.inventory} left). Want me to hold it?`
            : `${product.name} just sold out — want a restock alert?`;
        handoff = false;
      }
    } catch {
      // fall through to the canned reply
    }
  }

  return NextResponse.json({ reply, handoff });
}
