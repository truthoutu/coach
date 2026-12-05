export const DEFAULT_CURRENCY = "EUR";

const CURRENCY_LOCALES: Record<string, string> = {
  EUR: "pt-PT",
  USD: "en-US",
  GBP: "en-GB",
  NGN: "en-NG",
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  GBP: "£",
  EUR: "€",
  NGN: "₦",
};

export function formatPrice(amount: number | string, currency = DEFAULT_CURRENCY): string {
  const value = typeof amount === "string" ? parseFloat(amount) : amount;
  const safe = Number.isFinite(value) ? value : 0;
  const locale = CURRENCY_LOCALES[currency] ?? "pt-PT";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${CURRENCY_SYMBOLS[currency] ?? "€"}${safe.toFixed(2)}`;
  }
}

export function toNumber(value: number | string): number {
  const n = typeof value === "string" ? parseFloat(value) : value;
  return Number.isFinite(n) ? n : 0;
}