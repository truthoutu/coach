export interface CheckoutConfig {
  provider: "manual";
  testMode: false;
  methods: CheckoutMethodOption[];
  unavailableMethods: UnavailablePaymentMethod[];
  deliveryMethods: DeliveryMethod[];
  defaultDeliveryMethod: DeliveryMethodId;
  currency: string;
  cardMode: "capture";
}

export interface CheckoutMethodOption {
  id: "card" | "bitcoin" | "zelle" | "chime" | "cashapp" | "gift_card";
  label: string;
  description: string;
}

export interface UnavailablePaymentMethod {
  id: "card" | "bitcoin" | "zelle" | "chime" | "cashapp" | "gift_card";
  label: string;
  reason: string;
}

export interface DeliveryMethod {
  id: DeliveryMethodId;
  label: string;
  description: string;
  minDays: number;
  maxDays: number;
  price: number;
}

export interface Totals {
  itemsTotal: number;
  shippingCost: number;
  discountTotal: number;
  total: number;
  currency: string;
}

export interface QuoteResult {
  lines: PricedLine[];
  deliveryMethodId: string;
  deliveryLabel: string;
  deliveryEstimate: string;
  totals: Totals;
  discount: AppliedDiscount | null;
  discountError: string | null;
  itemCount: number;
  adjustments: QuantityAdjustment[];
}

export interface PricedLine {
  id: string;
  productId: string;
  name: string;
  colourway: string | null;
  sku: string | null;
  image: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface QuantityAdjustment {
  lineId: string;
  name: string;
  requested: number;
  applied: number;
  reason: "stock" | "sold-out";
}

export interface AppliedDiscount {
  code: string;
  label: string;
  amount: number;
}

export interface Address {
  firstName: string;
  lastName: string;
  address: string;
  city: string;
  postalCode: string;
  country: string;
}

export interface ContactForm {
  email: string;
  phone: string;
}

export type Phase = "form" | "processing" | "redirecting";

export type DeliveryMethodId = "standard" | "express";