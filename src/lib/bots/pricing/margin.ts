import { PriceCalculation, MarginViolation } from "./types";

const DEFAULT_MARGIN_FLOOR = 0.4;
const DEFAULT_SHIPPING_COST = 15;

export function calculatePrice(params: {
  basePrice: number;
  currency: string;
  eurRate: number;
  marginFloor?: number;
  shippingCost?: number;
  cost?: number;
  compareAtPrice?: number | null;
}): PriceCalculation {
  const marginFloor = params.marginFloor ?? DEFAULT_MARGIN_FLOOR;
  const shippingCost = params.shippingCost ?? DEFAULT_SHIPPING_COST;
  const basePrice = params.basePrice;
  const eurRate = params.eurRate;
  const cost = params.cost ?? basePrice / (1 + marginFloor);

  const minimumPrice = cost * (1 + marginFloor) + shippingCost;
  const eurPrice = basePrice * eurRate;

  let finalPrice = basePrice;
  let blockedByMarginFloor = false;

  if (basePrice < minimumPrice) {
    finalPrice = minimumPrice;
    blockedByMarginFloor = true;
  }

  return {
    productId: "",
    basePrice,
    currency: params.currency,
    eurPrice: Number(eurPrice.toFixed(2)),
    eurRate,
    marginFloor,
    minimumPrice: Number(minimumPrice.toFixed(2)),
    finalPrice: Number(finalPrice.toFixed(2)),
    compareAtPrice: params.compareAtPrice ?? null,
    blockedByMarginFloor,
  };
}

export function checkMarginViolation(calculation: PriceCalculation): MarginViolation | null {
  if (calculation.blockedByMarginFloor) {
    return {
      productId: calculation.productId,
      sku: null,
      name: "",
      currentPrice: calculation.basePrice,
      minimumPrice: calculation.minimumPrice,
      marginFloor: calculation.marginFloor,
      currency: calculation.currency,
    };
  }
  return null;
}