import { BotType } from "@prisma/client";

export type BotDefinition = {
  type: BotType;
  name: string;
  purpose: string;
  defaultSchedule: string | null;
  requiresApproval: boolean;
};

export const BOT_REGISTRY: BotDefinition[] = [
  {
    type: BotType.CATALOG,
    name: "Catalog Bot",
    purpose: "Scrape coach.com, upsert products by SKU, flag price drift, mirror images.",
    defaultSchedule: "0 */6 * * *",
    requiresApproval: true,
  },
  {
    type: BotType.MERCHANDISING,
    name: "Merchandising Bot",
    purpose: "Select New Arrivals, hero rotation (4 slots), assign badges from inventory & sell-through velocity.",
    defaultSchedule: "0 */4 * * *",
    requiresApproval: true,
  },
  {
    type: BotType.PRICING,
    name: "Pricing Bot",
    purpose: "FX conversion (USD→EUR), enforce margin floor, manage sale campaigns, auto-activate Black Friday.",
    defaultSchedule: "0 * * * *",
    requiresApproval: true,
  },
  {
    type: BotType.ORDER_OPS,
    name: "Order Ops Bot",
    purpose: "Watch PENDING_PAYMENT, auto-verify Bitcoin via mempool, nudge Zelle/Chime manually, escalate stale orders.",
    defaultSchedule: "*/15 * * * *",
    requiresApproval: false,
  },
  {
    type: BotType.SUPPORT,
    name: "Support Bot",
    purpose: "Answer sizing, shipping, returns, order lookup — all scoped to customer email.",
    defaultSchedule: null,
    requiresApproval: false,
  },
  {
    type: BotType.PARITY,
    name: "Parity/QA Bot",
    purpose: "Diff build vs Coach tokens, catch color regressions (#c0392b), dead links, missing badges, Lighthouse drops.",
    defaultSchedule: "0 2 * * *",
    requiresApproval: false,
  },
  {
    type: BotType.IMPORT,
    name: "Import Bot (Legacy)",
    purpose: "Import product facts, maintain SKU/category mappings, and mirror images locally.",
    defaultSchedule: "0 */6 * * *",
    requiresApproval: true,
  },
  {
    type: BotType.FULFILMENT,
    name: "Fulfilment Bot (Legacy)",
    purpose: "Route paid orders to bulk stock or dropship purchasing and track inbound delivery.",
    defaultSchedule: "*/15 * * * *",
    requiresApproval: true,
  },
  {
    type: BotType.MARGIN,
    name: "Margin Bot (Legacy)",
    purpose: "Calculate retail, shipping, FX, fees, and product-level margin floors.",
    defaultSchedule: "0 * * * *",
    requiresApproval: true,
  },
];

export function getBot(type: BotType) {
  return BOT_REGISTRY.find((bot) => bot.type === type);
}