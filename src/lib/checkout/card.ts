/**
 * Card-entry helpers for the checkout.
 *
 * These are *presentation and validation* helpers only. When a real provider is
 * connected the shopper finishes on the provider's hosted page (Stripe), so the
 * number typed here is never sent anywhere: the panel formats it, checks it and
 * shows the detected brand so a typo is caught before the redirect. In the local
 * sandbox the same helpers drive the test form.
 *
 * Pure functions, no React, no `server-only` — importable from either side.
 */

export interface CardInput {
  number: string;
  name: string;
  expiry: string;
  cvc: string;
}

export type CardBrand = "visa" | "mastercard" | "amex" | "discover" | "unknown";

const BRAND_LABELS: Record<CardBrand, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  discover: "Discover",
  unknown: "Card",
};

/** Digits only, capped so a pasted line of text cannot overflow the field. */
export function cardDigits(value: string, max = 19): string {
  return value.replace(/\D/g, "").slice(0, max);
}

/** "4242424242424242" → "4242 4242 4242 4242" (Amex groups 4-6-5). */
export function formatCardNumber(value: string): string {
  const digits = cardDigits(value);
  const groups = detectBrand(digits) === "amex" ? [4, 6, 5] : [4, 4, 4, 4];
  const parts: string[] = [];
  let index = 0;
  for (const size of groups) {
    if (index >= digits.length) break;
    parts.push(digits.slice(index, index + size));
    index += size;
  }
  if (index < digits.length) parts.push(digits.slice(index));
  return parts.join(" ");
}

/** "1226" → "12/26"; keeps the slash when the shopper types it. */
export function formatExpiry(value: string): string {
  const digits = cardDigits(value, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function detectBrand(number: string): CardBrand {
  const digits = cardDigits(number);
  if (/^4/.test(digits)) return "visa";
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "mastercard";
  if (/^3[47]/.test(digits)) return "amex";
  if (/^6(?:011|5|4[4-9])/.test(digits)) return "discover";
  return "unknown";
}

export function cardBrandLabel(number: string): string {
  return BRAND_LABELS[detectBrand(number)];
}

/** Luhn checksum — catches most single-digit typos and transpositions. */
export function luhnValid(number: string): boolean {
  const digits = cardDigits(number);
  if (digits.length < 12) return false;
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

/** True when MM/YY is a real month that has not already passed. */
export function expiryValid(monthYear: string, now = new Date()): boolean {
  const digits = cardDigits(monthYear, 4);
  if (digits.length !== 4) return false;
  const month = Number(digits.slice(0, 2));
  const year = 2000 + Number(digits.slice(2));
  if (month < 1 || month > 12) return false;
  // A card is valid through the last day of its expiry month.
  const expiresAfter = new Date(year, month, 1);
  return expiresAfter > now;
}

/** CVC length depends on the brand: Amex uses 4 digits, everyone else 3. */
export function cvcValid(cvc: string, number: string): boolean {
  const digits = cardDigits(cvc, 4);
  return detectBrand(number) === "amex" ? digits.length === 4 : digits.length === 3;
}

export interface CardValidation {
  number?: string;
  name?: string;
  expiry?: string;
  cvc?: string;
}

/**
 * Field-by-field messages, shaped exactly like `FieldErrors` so the checkout can
 * merge them with the address errors and highlight the right input.
 */
export function validateCard(input: CardInput, now = new Date()): CardValidation {
  const errors: CardValidation = {};
  const digits = cardDigits(input.number);

  if (digits.length === 0) errors.number = "Enter your card number.";
  else if (digits.length < 12) errors.number = "That card number looks too short.";
  else if (!luhnValid(digits)) errors.number = "Check the card number — one digit may be wrong.";

  if (input.name.trim().length < 2) errors.name = "Enter the name printed on the card.";

  if (cardDigits(input.expiry, 4).length !== 4) errors.expiry = "Use MM/YY.";
  else if (!expiryValid(input.expiry, now)) errors.expiry = "That date has passed.";

  if (!cvcValid(input.cvc, input.number)) {
    errors.cvc = detectBrand(input.number) === "amex" ? "Amex CVC is 4 digits." : "CVC is 3 digits.";
  }

  return errors;
}

/** Non-sensitive summary we are happy to keep client-side for the order page. */
export function cardSummary(input: CardInput): { brand: string; last4: string } {
  return { brand: cardBrandLabel(input.number), last4: cardDigits(input.number).slice(-4) };
}
