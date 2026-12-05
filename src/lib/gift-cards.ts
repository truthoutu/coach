import "server-only";

import crypto from "crypto";
import { GIFT_CARD_BRANDS, GIFT_CARD_BRAND_IDS, findGiftCardBrand } from "./gift-card-brands";

/**
 * Key material for gift card secrets — always 32 bytes for AES-256-GCM.
 *
 * Two encodings are accepted because both are in use across deployments:
 *   - 64 hexadecimal characters (the documented format, `openssl rand -hex 32`)
 *   - 32 raw bytes encoded as standard base64 (`openssl rand -base64 32`)
 *
 * A wrong-length key fails loudly at the first submission rather than silently
 * producing ciphertext nobody can ever decrypt.
 */
function getEncryptionKey(): Buffer {
  const raw = (process.env.GIFT_CARD_ENC_KEY ?? "").trim();
  if (!raw) throw new Error("GIFT_CARD_ENC_KEY is not set");

  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("GIFT_CARD_ENC_KEY must be 64 hex characters or 32 bytes of base64");
  }
  return key;
}

/** Encrypts a secret (code or PIN) using AES-256-GCM. Returns base64 ciphertext. */
export function encryptGiftCardSecret(secret: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, ciphertext, authTag]).toString("base64");
}

/** Decrypts a secret previously encrypted with `encryptGiftCardSecret`. */
export function decryptGiftCardSecret(ciphertextBase64: string): string {
  const key = getEncryptionKey();
  const buf = Buffer.from(ciphertextBase64, "base64");
  if (buf.length < 12 + 16) throw new Error("Invalid ciphertext length");
  const iv = buf.subarray(0, 12);
  const authTag = buf.subarray(buf.length - 16);
  const ciphertext = buf.subarray(12, buf.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

/** Returns the last 4 characters of a code for display. */
export function last4OfCode(code: string): string {
  const cleaned = code.replace(/\s/g, "").toUpperCase();
  return cleaned.slice(-4);
}

export interface GiftCardSubmissionInput {
  brand?: string;
  code?: string;
  pin?: string;
  claimedValue?: number;
}

export interface GiftCardValidationResult {
  ok: boolean;
  error?: string;
  brand?: string;
  code?: string;
  pin?: string;
  claimedValue?: number;
}

/**
 * Validates a gift card submission from the checkout form.
 * Does NOT verify the balance — that is done manually by the team.
 */
export function validateGiftCardSubmission(input: GiftCardSubmissionInput): GiftCardValidationResult {
  const brand = input.brand ? findGiftCardBrand(input.brand) : null;
  if (!brand) {
    return { ok: false, error: "Please choose a valid gift card brand." };
  }

  const code = input.code ? input.code.replace(/\s/g, "").toUpperCase() : "";
  if (!code || code.length < brand.minCodeLength || code.length > brand.maxCodeLength) {
    return {
      ok: false,
      error: `Gift card code must be ${brand.minCodeLength}–${brand.maxCodeLength} characters for ${brand.label}.`,
    };
  }

  const pin = input.pin ? input.pin.replace(/\s/g, "") : undefined;
  if (pin && pin.length > 10) {
    return { ok: false, error: "PIN is too long (max 10 characters)." };
  }

  // The form sends the balance as a string ("300"), so accept both shapes
  // rather than silently dropping the amount the customer declared.
  const claimedRaw =
    typeof input.claimedValue === "number"
      ? input.claimedValue
      : Number(String(input.claimedValue ?? "").replace(/[^0-9.]/g, ""));
  const claimedValue =
    Number.isFinite(claimedRaw) && claimedRaw > 0 ? Math.round(claimedRaw * 100) / 100 : undefined;

  return {
    ok: true,
    brand: brand.id,
    code,
    pin,
    claimedValue,
  };
}