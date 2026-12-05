import { formatPrice } from "@/lib/money";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const POSTAL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\s-]{1,11}$/;

export function validateEmail(email: string): string | null {
  const e = email.trim();
  if (!e) return "Enter your email address.";
  if (!EMAIL_PATTERN.test(e)) return "Enter a valid email address.";
  return null;
}

export function validatePhone(phone: string): string | null {
  const p = phone.trim().replace(/\D/g, "");
  if (phone && p.length < 7) return "Enter a valid phone number.";
  return null;
}

export function validateAddress(
  addr: { firstName: string; lastName: string; address: string; city: string; postalCode: string; country: string }
): { errors: Record<string, string>; isValid: boolean } {
  const errors: Record<string, string> = {};
  
  if (!addr.firstName.trim()) errors.firstName = "Enter a first name.";
  if (!addr.lastName.trim()) errors.lastName = "Enter a last name.";
  if (!addr.address.trim()) errors.address = "Enter a street address.";
  if (!addr.city.trim()) errors.city = "Enter a city.";
  if (!POSTAL_PATTERN.test(addr.postalCode)) errors.postalCode = "Enter a valid postal code.";
  if (!addr.country.trim()) errors.country = "Choose a country.";
  
  return { errors, isValid: Object.keys(errors).length === 0 };
}

export function formatCurrency(amount: number, currency: string): string {
  const symbols: Record<string, string> = { EUR: "€", USD: "$", GBP: "£", NGN: "₦" };
  return `${symbols[currency ?? "EUR"] ?? "€"}${amount.toFixed(2)}`;
}