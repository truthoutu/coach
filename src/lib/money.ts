export const DEFAULT_CURRENCY = "USD";

const CURRENCY_LABELS: Record<string, string> = {
  USD: "$",
  CAD: "CA$",
  CHF: "CHF ",
  PHP: "₱",
  AUD: "A$",
  HUF: "Ft ",
  PLN: "zł ",
  GBP: "£",
  EUR: "€",
  NGN: "₦",
};

/** Map locale country code → preferred display currency. */
export const LOCALE_CURRENCY: Record<string, string> = {
  US: "USD",
  CA: "CAD",
  CH: "CHF",
  PH: "PHP",
  AU: "AUD",
  HU: "HUF",
  PL: "PLN",
};

export function formatPrice(amount: number | string, currency = DEFAULT_CURRENCY): string {
  const value = typeof amount === "string" ? parseFloat(amount) : amount;
  const safe = Number.isFinite(value) ? value : 0;
  // HUF and PLN commonly omit decimals in retail
  if (currency === "HUF" || currency === "PLN") {
    return `${CURRENCY_LABELS[currency] ?? ""}${Math.round(safe)}`;
  }
  return `${CURRENCY_LABELS[currency] ?? "$"}${safe.toFixed(2)}`;
}

export function toNumber(value: number | string): number {
  const n = typeof value === "string" ? parseFloat(value) : value;
  return Number.isFinite(n) ? n : 0;
}
