import { BadgeType as PrismaBadgeType } from "@prisma/client";

export type BadgeType = PrismaBadgeType;

export interface MerchandisingBotOptions {
  dryRun?: boolean;
  lookbackDays?: number;
}

export interface MerchandisingBotResult {
  productsInspected: number;
  badgesAssigned: Record<BadgeType, number>;
  heroSelection: HeroSlot[];
  newArrivals: NewArrivalSlot[];
  dryRun: boolean;
}

export interface HeroSlot {
  slot: 1 | 2 | 3 | 4;
  productId: string;
  productName: string;
  reason: string;
  badge: BadgeType | null;
}

export interface NewArrivalSlot {
  rank: number;
  productId: string;
  productName: string;
  isNew: boolean;
  createdAt: Date;
}

export interface BadgeAssignment {
  productId: string;
  type: BadgeType;
  source: "inventory" | "velocity" | "manual" | "campaign";
  expiresAt?: Date;
}

export interface SellThroughData {
  productId: string;
  sku: string | null;
  name: string;
  inventory: number;
  soldQuantity: number;
  sellThroughRate: number;
}

export const BADGE_PRIORITY: BadgeType[] = [
  "SOLD_OUT",
  "ALMOST_GONE",
  "TOP_RATED",
  "NEW_ARRIVAL",
  "BESTSELLER",
  "SALE",
];

export const INVENTORY_THRESHOLDS = {
  SOLD_OUT: 0,
  ALMOST_GONE: 3,
};

export const SELL_THROUGH_THRESHOLDS = {
  TOP_RATED: 0.7,
  BESTSELLER: 0.5,
};

export const LOOKBACK_DAYS = 30;