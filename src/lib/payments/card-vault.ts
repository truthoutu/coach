import "server-only";

import crypto from "crypto";
import {
  cardDigits,
  cardBrandLabel,
  cvcValid,
  detectBrand,
  expiryValid,
  luhnValid,
  type CardInput,
} from "@/lib/checkout/card";

/**
 * The card vault.
 *
 * When no hosted provider is connected (`cardPaymentMode() === "capture"`),
 * the checkout collects the card on site and this module keeps it safe:
 * the PAN and CVC are encrypted with AES-256-GCM before they ever reach the
 * database (same pattern as `@/lib/gift-cards`), only the non-sensitive
 * summary (brand, last four, holder, expiry) is stored in plain columns, and
 * the full details are decrypted one order at a time by the admin reveal
 * route — never listed, never logged, never cached.
 *
 * Validation reuses the pure helpers from `@/lib/checkout/card`, so the
 * browser's pre-submit check and the server's authoritative check can never
 * disagree about what a valid card looks like.
 */

export interface StoredCardDetails {
  brand: string;
  last4: string;
  holder: string;
  /** MM/YY exactly as submitted. */
  expiry: string;
}

export interface DecryptedCardDetails extends StoredCardDetails {
  number: string;
  cvc: string;
}

/**
 * Key material — always 32 bytes for AES-256-GCM.
 *
 * `CARD_ENC_KEY` is preferred; when it is not set the existing
 * `GIFT_CARD_ENC_KEY` is reused so deployments that already have one key do
 * not need a second. Same two encodings as the gift-card key: 64 hex
 * characters or 32 raw bytes of base64. A wrong-length key fails loudly at
 * the first submission rather than silently producing ciphertext nobody can
 * ever decrypt.
 */
function getEncryptionKey(): Buffer {
  const raw = ((process.env.CARD_ENC_KEY ?? "") || (process.env.GIFT_CARD_ENC_KEY ?? "")).trim();
  if (!raw) throw new Error("CARD_ENC_KEY (or GIFT_CARD_ENC_KEY) is not set");

  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("CARD_ENC_KEY must be 64 hex characters or 32 bytes of base64");
  }
  return key;
}

/** Encrypts the PAN + CVC into one base64 blob (iv + ciphertext + auth tag). */
export function encryptCardDetails(input: { number: string; cvc: string }): string {
  const key = getEncryptionKey();
  const secret = `${cardDigits(input.number)}|${cardDigits(input.cvc, 4)}`;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, ciphertext, authTag]).toString("base64");
}

/** Decrypts a blob produced by `encryptCardDetails`. */
export function decryptCardDetails(ciphertextBase64: string): { number: string; cvc: string } {
  const key = getEncryptionKey();
  const buf = Buffer.from(ciphertextBase64, "base64");
  if (buf.length < 12 + 16) throw new Error("Invalid ciphertext length");
  const iv = buf.subarray(0, 12);
  const authTag = buf.subarray(buf.length - 16);
  const ciphertext = buf.subarray(12, buf.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  const secret = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  const [number, cvc] = secret.split("|");
  return { number: number ?? "", cvc: cvc ?? "" };
}

/**
 * Server-side validation. Returns field messages shaped exactly like
 * `validateCard`'s output (`card.number`, …) so the session route can merge
 * them with the address errors and highlight the right input.
 */
export function validateCardDetails(input: Partial<CardInput>, now = new Date()): Record<string, string> {
  const card: CardInput = {
    number: typeof input.number === "string" ? input.number : "",
    name: typeof input.name === "string" ? input.name : "",
    expiry: typeof input.expiry === "string" ? input.expiry : "",
    cvc: typeof input.cvc === "string" ? input.cvc : "",
  };
  const errors: Record<string, string> = {};
  const digits = cardDigits(card.number);

  if (digits.length === 0) errors["card.number"] = "Enter your card number.";
  else if (digits.length < 12) errors["card.number"] = "That card number looks too short.";
  else if (!luhnValid(digits)) errors["card.number"] = "Check the card number — one digit may be wrong.";

  if (card.name.trim().length < 2) errors["card.name"] = "Enter the name printed on the card.";

  if (cardDigits(card.expiry, 4).length !== 4) errors["card.expiry"] = "Use MM/YY.";
  else if (!expiryValid(card.expiry, now)) errors["card.expiry"] = "That date has passed.";

  if (!cvcValid(card.cvc, card.number)) {
    errors["card.cvc"] = detectBrand(card.number) === "amex" ? "Amex CVC is 4 digits." : "CVC is 3 digits.";
  }

  return errors;
}

/** Non-sensitive summary stored in plain columns and shown to the team. */
export function cardSummary(input: CardInput): StoredCardDetails {
  return {
    brand: cardBrandLabel(input.number),
    last4: cardDigits(input.number).slice(-4),
    holder: input.name.trim(),
    expiry: input.expiry.replace(/\D/g, "").length === 4 ? input.expiry : "",
  };
}
