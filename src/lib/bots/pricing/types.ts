export interface PricingBotOptions {
  dryRun?: boolean;
  forceRecalc?: boolean;
}

export interface PricingBotResult {
  productsProcessed: number;
  pricesUpdated: number;
  campaignsActivated: number;
  campaignsDeactivated: number;
  marginViolations: MarginViolation[];
  dryRun: boolean;
}

export interface MarginViolation {
  productId: string;
  sku: string | null;
  name: string;
  currentPrice: number;
  minimumPrice: number;
  marginFloor: number;
  currency: string;
}

export interface PriceCalculation {
  productId: string;
  basePrice: number;
  currency: string;
  eurPrice: number;
  eurRate: number;
  marginFloor: number;
  minimumPrice: number;
  finalPrice: number;
  compareAtPrice: number | null;
  blockedByMarginFloor: boolean;
}

export interface CampaignEvaluation {
  campaignId: string;
  campaignName: string;
  action: "activate" | "deactivate" | "none";
  eligibleProducts: number;
}