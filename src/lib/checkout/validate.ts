import type { Address } from "./types";

/**
 * Form validation for the checkout, written once and run twice: in the browser
 * to put the message next to the field, and in `/api/checkout/session` so the
 * order the provider is asked to charge is always backed by a complete address.
 */
export type FieldErrors = Record<string, string>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const POSTAL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\s-]{1,11}$/;

export const EMPTY_ADDRESS: Address = {
  firstName: "",
  lastName: "",
  address: "",
  city: "",
  postalCode: "",
  country: "United States",
};

/** Collapses incidental whitespace so "  Jane   Doe " cannot defeat a check. */
export function clean(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function validateContact(input: { email: string; phone?: string }): FieldErrors {
  const errors: FieldErrors = {};
  const email = clean(input.email);

  if (!email) errors.email = "Enter your email address.";
  else if (!EMAIL_PATTERN.test(email)) errors.email = "Enter a valid email address.";

  const phone = clean(input.phone);
  if (phone && phone.replace(/\D/g, "").length < 7) {
    errors.phone = "Enter a valid phone number.";
  }
  return errors;
}

export function validateAddress(address: Address, prefix: "billing" | "delivery"): FieldErrors {
  const errors: FieldErrors = {};
  const at = (field: keyof Address) => `${prefix}.${field}`;

  if (!clean(address.firstName)) errors[at("firstName")] = "Enter a first name.";
  if (!clean(address.lastName)) errors[at("lastName")] = "Enter a last name.";
  if (!clean(address.address)) errors[at("address")] = "Enter a street address.";
  if (!clean(address.city)) errors[at("city")] = "Enter a city.";
  if (!POSTAL_PATTERN.test(clean(address.postalCode))) errors[at("postalCode")] = "Enter a valid postal code.";
  if (!clean(address.country)) errors[at("country")] = "Choose a country.";

  return errors;
}

export function isAddressComplete(address: Address): boolean {
  return Object.keys(validateAddress(address, "billing")).length === 0;
}

/**
 * Coerces arbitrary JSON into an `Address`. Everything is trimmed and unknown
 * fields are dropped, so a route can hand the result straight to validation and
 * then to the order record.
 */
export function parseAddress(input: unknown): Address {
  const record = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const text = (key: keyof Address): string =>
    typeof record[key] === "string" ? clean(record[key] as string) : "";

  return {
    firstName: text("firstName"),
    lastName: text("lastName"),
    address: text("address"),
    address2: text("address2"),
    city: text("city"),
    postalCode: text("postalCode"),
    country: text("country") || EMPTY_ADDRESS.country,
  };
}

export function normaliseAddress(address: Address): Address {
  return {
    firstName: clean(address.firstName),
    lastName: clean(address.lastName),
    address: clean(address.address),
    address2: clean(address.address2),
    city: clean(address.city),
    postalCode: clean(address.postalCode).toUpperCase(),
    country: clean(address.country),
  };
}

export function fullName(address: Address): string {
  return `${clean(address.firstName)} ${clean(address.lastName)}`.trim();
}

/** Multi-line postal block for the confirmation screen. */
export function formatAddress(address: Address): string {
  return [fullName(address), clean(address.address), clean(address.address2), `${clean(address.postalCode)} ${clean(address.city)}`.trim(), clean(address.country)]
    .filter((line) => line.length > 0)
    .join("\n");
}

export interface CheckoutValidationInput {
  email: string;
  phone?: string;
  billing: Address;
  /** Only present when the shopper chose a separate delivery address. */
  delivery: Address | null;
}

/**
 * Everything the server needs before it may create a payment session. Keys are
 * dotted (`billing.postalCode`) so the form can route each message to a field.
 */
export function validateCheckout(input: CheckoutValidationInput): FieldErrors {
  const errors: FieldErrors = { ...validateContact(input) };
  Object.assign(errors, validateAddress(input.billing, "billing"));
  if (input.delivery) Object.assign(errors, validateAddress(input.delivery, "delivery"));
  return errors;
}
