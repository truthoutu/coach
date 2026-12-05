/**
 * Supported gift-card brands for the alternative "pay with gift card"
 * checkout method. `id` is the stable value persisted on the order
 * (`giftCard.brand`) and `label` is the human-readable name shown in
 * selects and confirmation copy.
 */
export interface GiftCardBrand {
  id: string;
  label: string;
  minCodeLength: number;
  maxCodeLength: number;
}

export const GIFT_CARD_BRANDS: GiftCardBrand[] = [
  { id: "COACH", label: "Coach", minCodeLength: 8, maxCodeLength: 25 },
  { id: "AMAZON", label: "Amazon", minCodeLength: 8, maxCodeLength: 20 },
  { id: "VISA", label: "Visa Prepaid", minCodeLength: 12, maxCodeLength: 25 },
  { id: "MASTERCARD", label: "Mastercard Prepaid", minCodeLength: 12, maxCodeLength: 25 },
  { id: "STEAM", label: "Steam", minCodeLength: 10, maxCodeLength: 25 },
  { id: "APPLE", label: "Apple / iTunes", minCodeLength: 12, maxCodeLength: 20 },
  { id: "GOOGLE_PLAY", label: "Google Play", minCodeLength: 12, maxCodeLength: 25 },
  { id: "SEPHORA", label: "Sephora", minCodeLength: 8, maxCodeLength: 25 },
  { id: "OTHER", label: "Other", minCodeLength: 4, maxCodeLength: 60 },
];

/** Server-side allowlist of brand ids (mirrors GIFT_CARD_BRANDS). */
export const GIFT_CARD_BRAND_IDS = GIFT_CARD_BRANDS.map((b) => b.id);

/** Look up a brand by id (case-insensitive); null when unknown. */
export function findGiftCardBrand(brandId: string): GiftCardBrand | null {
  const normalized = String(brandId || "").trim().toUpperCase();
  return GIFT_CARD_BRANDS.find((b) => b.id === normalized) ?? null;
}

/** Resolve a brand id to its display label, falling back to the raw id. */
export function giftCardBrandLabel(id: string | null | undefined): string {
  if (!id) return "";
  const match = GIFT_CARD_BRANDS.find((brand) => brand.id === id);
  return match ? match.label : id;
}
