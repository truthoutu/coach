"use client";

import { FormEvent, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, ArrowLeft, Lock } from "lucide-react";
import { useCart, type CartItem } from "@/context/CartContext";
import { LOCALES } from "@/lib/nav";
import { formatPrice } from "@/lib/money";
import { EMPTY_ADDRESS, validateCheckout, type FieldErrors } from "@/lib/checkout/validate";
import { validateCard, type CardInput } from "@/lib/checkout/card";
import { COUNTRIES } from "@/lib/checkout/countries";
import { GIFT_CARD_BRANDS } from "@/lib/gift-card-brands";
import type { Address, CheckoutConfig, PaymentMethodId, QuoteResult } from "@/lib/checkout/types";
import { normaliseMethodId } from "@/lib/payments/methods";
import BillingAddressForm from "./BillingAddressForm";
import PaymentDetails, { type GiftCardInput } from "./PaymentDetails";
import PaymentMethodSelector from "./PaymentMethodSelector";
import CardProcessing from "./CardProcessing";
import OrderTracker from "@/components/checkout/OrderTracker";
import { languages, translate, type Translate } from "./copy";

type Contact = { email: string; phone: string };
type BuyNowLine = Pick<CartItem, "id" | "productId" | "name" | "variantName" | "quantity" | "image">;

const EMPTY_CONTACT: Contact = { email: "", phone: "" };
const EMPTY_QUOTE: QuoteResult | null = null;
const COUNTRY_BY_REGION: Record<string, string> = { PT: "Portugal", FR: "France", DE: "Germany", ES: "Spain", IT: "Italy", GB: "United Kingdom", US: "United States" };

const ACTIVE_ORDER_KEY = "coach_active_order";

interface ActiveOrder {
  orderNumber: string;
  orderTotal: number;
  paymentMethod: string;
  email: string;
}

function saveActiveOrder(data: ActiveOrder) {
  try {
    sessionStorage.setItem(ACTIVE_ORDER_KEY, JSON.stringify(data));
    localStorage.setItem(ACTIVE_ORDER_KEY, JSON.stringify(data));
  } catch { /* private mode / quota */ }
}

function loadActiveOrder(): ActiveOrder | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_ORDER_KEY) || localStorage.getItem(ACTIVE_ORDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.orderNumber) return parsed as ActiveOrder;
  } catch { /* ignore */ }
  return null;
}

function clearActiveOrder() {
  try {
    sessionStorage.removeItem(ACTIVE_ORDER_KEY);
    localStorage.removeItem(ACTIVE_ORDER_KEY);
  } catch { /* ignore */ }
}

function CheckoutInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { cart, clearCart } = useCart();
  const [buyNowLine, setBuyNowLine] = useState<BuyNowLine | null>(null);
  const [config, setConfig] = useState<CheckoutConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [quote, setQuote] = useState<QuoteResult | null>(EMPTY_QUOTE);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [contact, setContact] = useState<Contact>(EMPTY_CONTACT);
  const [billing, setBilling] = useState<Address>({ ...EMPTY_ADDRESS, country: "Portugal" });
  const [delivery, setDelivery] = useState<Address>({ ...EMPTY_ADDRESS, country: "Portugal" });
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const [deliveryMethod, setDeliveryMethod] = useState("standard");
  const [discountCode, setDiscountCode] = useState("");
  const [language, setLanguage] = useState(0);
  const [discountDraft, setDiscountDraft] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [paymentMethod, setPaymentMethod] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [orderNumber, setOrderNumber] = useState("");
  const [orderTotal, setOrderTotal] = useState(0);
  const [phase, setPhase] = useState<"form" | "payment" | "confirmed">("form");
  const [restoring, setRestoring] = useState(true);
  const [marketing, setMarketing] = useState(false);
  const [card, setCard] = useState<CardInput>({ number: "", name: "", expiry: "", cvc: "" });
  const [giftCard, setGiftCard] = useState<GiftCardInput>({ brand: "COACH", code: "", pin: "", claimedValue: "" });
  const [processingCard, setProcessingCard] = useState(false);
  const [cardProcessingData, setCardProcessingData] = useState<{ brand: string; last4: string } | null>(null);
  const requestVersion = useRef(0);
  const attemptId = useRef<string | null>(null);

  // Default to the first available method once config loads
  useEffect(() => {
    if (config && config.methods.length > 0 && !paymentMethod) {
      setPaymentMethod(config.methods[0].id);
    }
  }, [config, paymentMethod]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("coach1:checkout:buy-now");
      if (raw) { setBuyNowLine(JSON.parse(raw) as BuyNowLine); sessionStorage.removeItem("coach1:checkout:buy-now"); }
      const saved = localStorage.getItem("coach1:locale");
      if (saved && LOCALES.some((locale) => locale.code === saved)) {
        setLanguage(({ FR: 1, DE: 2, ES: 3 })[saved as "FR" | "DE" | "ES"] ?? 0);
        const country = COUNTRY_BY_REGION[saved] ?? "Portugal";
        setBilling((current) => ({ ...current, country }));
        setDelivery((current) => ({ ...current, country }));
      }
      const language = localStorage.getItem("checkout:language");
      if (language && languages.includes(language as typeof languages[number])) setLanguage(languages.indexOf(language as typeof languages[number]));
    } catch { /* storage is optional */ }
  }, []);

  // Restore order after refresh / browser reopen
  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const fromUrl = searchParams.get("order")?.trim() || "";
      const stored = loadActiveOrder();
      const number = fromUrl || stored?.orderNumber || "";
      if (!number) { if (!cancelled) setRestoring(false); return; }
      // The form state does not survive a reload, but the address does. Without
      // it the tracker cannot offer order-specific notifications, and an opt-in
      // made there would be saved with no address to match the order against.
      if (stored?.email) setContact((current) => (current.email ? current : { ...current, email: stored.email }));
      if (stored && stored.orderNumber === number) {
        setOrderNumber(stored.orderNumber);
        setOrderTotal(stored.orderTotal);
        setPhase("payment");
      }
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(number)}/live?email=${encodeURIComponent(stored?.email || "")}`);
        if (res.ok) {
          const data = await res.json();
          if (cancelled) return;
          setOrderNumber(data.order.number);
          setOrderTotal(data.order.total);
          setPhase("payment");
          saveActiveOrder({ orderNumber: data.order.number, orderTotal: data.order.total, paymentMethod: data.order.paymentMethod, email: stored?.email || "" });
          const url = new URL(window.location.href);
          if (url.searchParams.get("order") !== data.order.number) {
            url.searchParams.set("order", data.order.number);
            window.history.replaceState({}, "", url.toString());
          }
        } else if (res.status === 404) {
          clearActiveOrder();
          if (!cancelled) { setPhase("form"); setOrderNumber(""); }
        }
      } catch { /* offline */ } finally {
        if (!cancelled) setRestoring(false);
      }
    }
    void restore();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const lineItems = useMemo(() => buyNowLine ? [buyNowLine] : cart, [buyNowLine, cart]);
  const t = translate(language);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/checkout/config", { cache: "no-store", signal: controller.signal })
      .then(async (res) => { const data = await res.json(); if (!res.ok) throw new Error(data.error ?? "Checkout configuration failed."); return data as CheckoutConfig; })
      .then((data) => { setConfig(data); setDeliveryMethod(data.defaultDeliveryMethod); })
      .catch((error: unknown) => { if ((error as Error).name !== "AbortError") setConfigError(error instanceof Error ? error.message : "Checkout configuration failed."); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const version = ++requestVersion.current;
    const controller = new AbortController();
    if (lineItems.length === 0) { setQuote(null); setQuoteError(null); return () => controller.abort(); }
    setRefreshing(true);
    setQuoteError(null);
    fetch("/api/checkout/quote", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal: controller.signal, body: JSON.stringify({ items: lineItems.map((item) => ({ productId: item.productId, quantity: item.quantity, variantName: item.variantName })), deliveryMethod, discountCode }) })
      .then(async (res) => { const data = await res.json(); if (!res.ok) throw new Error(data.error ?? "Unable to price your order."); return data as { quote: QuoteResult }; })
      .then((data) => { if (version === requestVersion.current && !controller.signal.aborted) { setQuote(data.quote); setRefreshing(false); } })
      .catch((error: unknown) => { if (version === requestVersion.current && (error as Error).name !== "AbortError") { setQuote(null); setQuoteError(error instanceof Error ? error.message : "Unable to price your order."); } });
    return () => controller.abort();
  }, [lineItems, deliveryMethod, discountCode]);

  const updateContact = (key: keyof Contact, value: string) => { setContact((current) => ({ ...current, [key]: value })); setFieldErrors((current) => { const next = { ...current }; delete next[key]; return next; }); };
  const updateAddress = (kind: "billing" | "delivery", key: keyof Address, value: string) => { const setter = kind === "billing" ? setBilling : setDelivery; setter((current) => ({ ...current, [key]: value })); setFieldErrors((current) => { const next = { ...current }; delete next[`${kind}.${key}`]; return next; }); };

  const updateCard = (patch: Partial<CardInput>) => {
    setCard((current) => ({ ...current, ...patch }));
    setFieldErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[`card.${key}`];
      return next;
    });
  };

  const updateGiftCard = (patch: Partial<GiftCardInput>) => {
    setGiftCard((current) => ({ ...current, ...patch }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next["giftCard.code"];
      return next;
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (processing || refreshing || !config || !quote || config.methods.length === 0 || !paymentMethod) return;
    const errors = validateCheckout({ email: contact.email, phone: contact.phone, billing, delivery: sameAsBilling ? null : delivery });
    // Card fields are only collected here when we are in capture mode (no hosted
    // provider). A real Stripe key takes the card on its own page, so there is
    // nothing to validate client-side.
    if (paymentMethod === "card" && config.cardMode === "capture") {
      const cardErrors = validateCard(card);
      for (const [field, message] of Object.entries(cardErrors)) errors[`card.${field}`] = message;
    }
    if (paymentMethod === "gift_card") {
      const code = giftCard.code.replace(/\s/g, "");
      const brand = GIFT_CARD_BRANDS.find((option) => option.id === giftCard.brand);
      if (!code) errors["giftCard.code"] = "Enter the gift card code.";
      else if (brand && (code.length < brand.minCodeLength || code.length > brand.maxCodeLength)) {
        errors["giftCard.code"] = `${brand.label} codes are ${brand.minCodeLength}–${brand.maxCodeLength} characters.`;
      }
    }
    if (Object.keys(errors).length > 0) { setFieldErrors(errors); setSubmitError("Please check the highlighted fields."); return; }
    setProcessing(true); setSubmitError(null); setFieldErrors({});
    const id = attemptId.current ?? crypto.randomUUID(); attemptId.current = id;
    try {
      const res = await fetch("/api/checkout/session", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": id }, cache: "no-store", body: JSON.stringify({ attemptId: id, items: lineItems.map((item) => ({ productId: item.productId, quantity: item.quantity, variantName: item.variantName })), deliveryMethod, discountCode, email: contact.email, phone: contact.phone, billing, deliverySameAsBilling: sameAsBilling, delivery: sameAsBilling ? billing : delivery, paymentMethod, ...(paymentMethod === "gift_card" ? { giftCard } : {}), ...(paymentMethod === "card" && config.cardMode === "capture" ? { card } : {}) }) });
      const data = await res.json();
      if (!res.ok) { if (data.fields) setFieldErrors(data.fields); throw new Error(data.error ?? "We couldn't start payment."); }
      const total = Number(data.total ?? quote.totals.total);
      sessionStorage.setItem("coach1:checkout:source", buyNowLine ? "buy-now" : "bag");
      saveActiveOrder({ orderNumber: data.orderNumber, orderTotal: total, paymentMethod, email: contact.email });

      // Manual methods have no provider page: the order is already saved with
      // the merchant's payment instructions, so the shopper goes straight to the
      // order tracker where they can pay and mark "I have paid".
      if (data.manual) {
        attemptId.current = null;
        setOrderNumber(data.orderNumber);
        setOrderTotal(total);
        setPhase("payment");
        router.replace(`/checkout?order=${encodeURIComponent(data.orderNumber)}`);
        setProcessing(false);
        return;
      }

      // Card: the shopper finishes on the provider's hosted page. Keep the
      // button busy — this window is about to navigate away.
      if (data.flow === "hosted" && !data.url) throw new Error("We couldn't start payment.");
      if (data.flow === "card") {
        // Capture mode: the card was validated and encrypted by the server and
        // the order is saved. Play the short processing animation, then hand the
        // shopper to the tracker, which polls for admin confirmation.
        attemptId.current = null;
        setOrderNumber(data.orderNumber);
        setOrderTotal(total);
        setCardProcessingData({ brand: data.summary?.brand ?? "Card", last4: data.summary?.last4 ?? "" });
        setProcessing(false);
        setProcessingCard(true);
        return;
      }
      if (!data.url) throw new Error("We couldn't start payment.");
      window.location.assign(String(data.url));
    } catch (error) { setSubmitError(error instanceof Error ? error.message : "We couldn't start payment."); setProcessing(false); }
  };

  const handleDone = useCallback(() => {
    clearCart();
    clearActiveOrder();
    setPhase("form");
    setOrderNumber("");
    setOrderTotal(0);
    router.push("/");
  }, [clearCart, router]);

  if (lineItems.length === 0) return <Shell><EmptyState />{config?.hasTrackedOrder && <p className="mt-4 text-center"><Link className="underline" href="/checkout/confirmed">{t("Track your order")}</Link></p>}</Shell>;
  if (configError) return <Shell><StateCard title="Checkout unavailable" message={configError} /></Shell>;
  if (!config) return <Shell><LoadingState label="Loading checkout…" /></Shell>;
  if (quoteError) return <Shell><StateCard title="Unable to price your order" message={quoteError} /></Shell>;
  if (!quote) return <Shell><LoadingState label="Updating your total…" /></Shell>;
  const currency = quote.totals.currency;
  const price = (value: number) => formatPrice(value, currency);
  const shipping = (value: number) => value ? price(value) : t("Complimentary");
  // Best-effort display metadata for the tracker's "declined" copy; the tracker
  // also reads the live order's gift-card row, so a refresh does not lose it.
  const giftCardBrandLabel = GIFT_CARD_BRANDS.find((brand) => brand.id === giftCard.brand)?.label ?? "";
  const giftCardLast4 = giftCard.code.replace(/\s/g, "").slice(-4).toUpperCase();

  // Order tracking phase
  if (phase === "payment" && orderNumber) {
    return (
      <OrderTracker
        orderNumber={orderNumber}
        orderTotal={orderTotal || quote.totals.total}
        paymentMethod={normaliseMethodId(paymentMethod)}
        email={contact.email}
        giftCardBrandLabel={giftCardBrandLabel}
        giftCardLast4={giftCardLast4}
        cardBrand={cardProcessingData?.brand}
        cardLast4={cardProcessingData?.last4}
        onDone={handleDone}
      />
    );
  }

  if (processingCard && cardProcessingData) {
    return (
      <CardProcessing
        amount={orderTotal || quote.totals.total}
        currency={currency}
        cardBrand={cardProcessingData.brand}
        cardLast4={cardProcessingData.last4}
        onDone={() => {
          setProcessingCard(false);
          setPhase("payment");
          router.replace(`/checkout?order=${encodeURIComponent(orderNumber)}`);
        }}
      />
    );
  }

  if (restoring) {
    return (
      <div className="min-h-screen bg-white text-black flex items-center justify-center">
        <div className="text-center space-y-3">
          <Loader2 size={28} className="animate-spin mx-auto text-black" />
          <p className="text-sm text-muted">Restoring your order…</p>
        </div>
      </div>
    );
  }

  return <Shell>
    <form onSubmit={submit} className="checkout-page mx-auto max-w-[1100px] text-[13px]">
      {/* Header: logo left, language right */}
      <header className="flex items-center justify-between border-b border-neutral-300 py-4">
        <Link href="/" aria-label="Coach home" className="inline-flex items-center">
          <span className="wordmark text-[25px] text-ink">Coach</span>
        </Link>
        <label className="flex items-center gap-2 text-[13px]">
          {t("Change Language")}
          <select className="border border-neutral-400 bg-white px-2 py-1 text-[13px]" value={language}
            onChange={e => {
              const index = Number(e.target.value);
              setLanguage(index);
              try { localStorage.setItem("checkout:language", languages[index]); } catch { /* optional */ }
            }}>
            {languages.map((label, index) => <option key={label} value={index}>{label}</option>)}
          </select>
        </label>
      </header>

      {/* Order summary table */}
      <section className="mt-6">
        <h2 className="text-[15px] font-bold">{t("Order summary")}</h2>
        <div className="mt-3 flex items-center border-b-2 border-neutral-800 pb-2 text-[12px] font-bold">
          <span className="flex-1" />
          <span className="w-24 text-center">{t("Quantity")}</span>
          <span className="w-24 text-right">{t("Price")}</span>
          <span className="w-24 text-right">{t("Total")}</span>
        </div>
        {quote.lines.map(line => (
          <div key={line.id} className="flex items-center border-b border-neutral-200 py-5">
            <div className="flex flex-1 items-start gap-4">
              {line.image && <img src={line.image} alt={line.name} className="h-20 w-20 flex-shrink-0 bg-[#f2f2f2] object-cover" />}
              <div className="min-w-0">
                <p className="text-[15px] font-bold leading-snug">{line.name}</p>
                {line.colourway && <p className="mt-1 text-[13px] text-neutral-700">{t("Color")}: {line.colourway}</p>}
              </div>
            </div>
            <span className="w-24 text-center">{line.quantity}</span>
            <span className="w-24 text-right">{price(line.unitPrice)}</span>
            <span className="w-24 text-right">{price(line.lineTotal)}</span>
          </div>
        ))}
        <div className="flex items-center justify-end py-4">
          <span className="text-[13px] text-neutral-700">{t("Items total")}</span>
          <span className="w-24 text-right text-[13px]">{price(quote.totals.itemsTotal)}</span>
        </div>
        <div className="mt-2 flex max-w-xs items-end gap-2">
          <label className="flex-1 text-[11px] uppercase tracking-wider text-neutral-600">{t("Discount code")}
            <input className="mt-1 w-full border border-neutral-400 px-2 py-1" value={discountDraft} maxLength={32}
              onChange={e => setDiscountDraft(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); setDiscountCode(discountDraft.trim()); } }} />
          </label>
          <button type="button" className="h-8 border border-black px-4 text-[12px]" onClick={() => setDiscountCode(discountDraft.trim())}>{t("Apply")}</button>
        </div>
        {quote.discountError && <p role="status" className="mt-1 text-alert">{quote.discountError}</p>}
      </section>

      {/* Express checkout */}
      <section className="mt-6 bg-[#f2f2f2] py-9">
        <h2 className="text-center text-[20px]">{t("Express checkout")}</h2>
        <div className="mt-5 flex justify-center">
          <button type="button" onClick={() => setPaymentMethod("card")} className="flex items-center gap-2 bg-black px-7 py-3 text-[14px] font-semibold text-white">
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
              <path fill="#EA4335" d="M12 5.5c1.6 0 3 .6 4.1 1.6l3-3C17.3 2.4 14.8 1.5 12 1.5 7.7 1.5 4 3.9 2.2 7.5l3.5 2.7C6.6 7.5 9.1 5.5 12 5.5Z" />
              <path fill="#4285F4" d="M22.5 12.2c0-.8-.1-1.4-.2-2H12v3.9h5.9c-.1 1-.8 2.5-2.3 3.5l3.4 2.7c2-1.9 3.5-4.6 3.5-8.1Z" />
              <path fill="#34A853" d="M5.7 14.8A6.1 6.1 0 0 1 5.4 12c0-1 .2-1.9.5-2.8L2.4 6.5A10.4 10.4 0 0 0 1.5 12c0 1.7.4 3.3 1.1 4.7l3.1-1.9Z" />
              <path fill="#FBBC05" d="M12 22.5c2.8 0 5.2-.9 6.9-2.5l-3.4-2.7c-.9.6-2.1 1-3.5 1-2.9 0-5.4-2-6.3-4.7l-3.1 1.9A10.5 10.5 0 0 0 12 22.5Z" />
            </svg>
            {t("Pay")}
          </button>
        </div>
      </section>
      {/* Billing + delivery addresses */}
      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-2">
        <section>
          <h2 className="border-b-2 border-neutral-800 pb-2 text-[15px] font-bold">{t("Billing address")}</h2>
          <div className="mt-5">
            <AddressBlock kind="billing" address={billing} contact={contact} errors={fieldErrors} onChange={updateAddress} onContact={updateContact} withContact t={t} />
          </div>
        </section>
        <section>
          <h2 className="border-b-2 border-neutral-800 pb-2 text-[15px] font-bold">{t("Delivery address")}</h2>
          <div className="mt-5 space-y-3">
            <label className="flex items-center gap-2"><input type="radio" name="delivery-address" checked={sameAsBilling} onChange={() => setSameAsBilling(true)} />{t("Default (same as billing address)")}</label>
            <label className="flex items-center gap-2"><input type="radio" name="delivery-address" checked={!sameAsBilling} onChange={() => setSameAsBilling(false)} />{t("Add an alternative delivery address")}</label>
          </div>
          {!sameAsBilling && <div className="mt-5"><AddressBlock kind="delivery" address={delivery} errors={fieldErrors} onChange={updateAddress} t={t} /></div>}
          <label className="mt-7 flex items-start gap-2 text-[13px]"><input type="checkbox" className="mt-1" checked={marketing} onChange={e => setMarketing(e.target.checked)} /><span>{t("I agree to receive information, special offers and promotions from Coach")}</span></label>
        </section>
      </div>
      <section>
        <h2>{t("Delivery method")}</h2>
        <div className="space-y-2">
          {config.deliveryMethods.map(method => <label key={method.id} className="flex items-start gap-2">
            <input type="radio" name="delivery-method" className="mt-1" checked={deliveryMethod === method.id} onChange={() => setDeliveryMethod(method.id)} />
            <span className="flex-1">{method.label}<small className="block text-neutral-600">{method.description}</small></span>
            <span>{shipping(method.price)}</span>
          </label>)}
        </div>
      </section>
      <section aria-busy={refreshing}>
        <h2>{t("Billing summary")}</h2>
        <dl className="space-y-1">
          <Row label={t("Items total")} value={price(quote.totals.itemsTotal)} />
          <Row label={t("Shipping")} value={shipping(quote.totals.shippingCost)} />
          {quote.discount && <Row label={t("Discount")} value={`−${price(quote.discount.amount)}`} />}
          <Row label={t("Order total")} value={price(quote.totals.total)} strong />
        </dl>
      </section>
      <PaymentMethodSelector config={config} selected={paymentMethod} onSelect={setPaymentMethod} t={t} />
      {/* The details for whichever tile is selected: card fields (sandbox),
          the merchant's Bitcoin address / Zelle recipient / $cashtag with a
          copy button, or the gift-card form. */}
      {paymentMethod && (
        <PaymentDetails
          config={config}
          method={paymentMethod as PaymentMethodId}
          total={quote.totals.total}
          currency={quote.totals.currency}
          card={card}
          onCardChange={updateCard}
          giftCard={giftCard}
          onGiftCardChange={updateGiftCard}
          errors={fieldErrors}
          t={t}
        />
      )}
      <section>
        <h2>{t("Transaction terms")}</h2>
        <p className="text-xs">{t("By placing your order, you agree to our")} <Link className="underline" href="/terms">{t("Terms of sale")}</Link> {t("and")} <Link className="underline" href="/privacy-policy">{t("Privacy policy")}</Link>.</p>
      </section>
      <button type="submit" disabled={processing || refreshing || !paymentMethod || !config.methods.length}
        className="mt-4 inline-flex min-h-10 items-center justify-center bg-black px-5 text-[13px] font-bold text-white disabled:opacity-50">
        {processing ? <><Lock size={16} /> {t("Processing…")}</> : t("Pay and place order")}
      </button>
      {submitError && <p className="mt-2 text-alert" role="alert">{submitError}</p>}
      <footer className="mt-7 flex flex-wrap justify-center gap-x-3 gap-y-1 bg-[#252525] px-3 py-2 text-[11px] text-white">
        <Link href="/customer-care">{t("Contact us")}</Link><span aria-hidden>|</span><Link href="/customer-care">{t("Help")}</Link><span aria-hidden>|</span>
        <Link href="/terms">{t("Terms & conditions")}</Link><span aria-hidden>|</span><Link href="/privacy-policy">{t("Privacy policy")}</Link>
        {config.hasTrackedOrder && <Link href="/checkout/confirmed">{t("Track your order")}</Link>}
      </footer>
    </form>
  </Shell>;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-4 ${strong ? "mt-2 border-t border-neutral-300 pt-2 font-bold" : ""}`}><dt>{label}</dt><dd>{value}</dd></div>;
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="flex items-center gap-3">
        <span className="w-28 flex-shrink-0 text-[13px]">{label}</span>
        <span className="flex-1">{children}</span>
      </label>
      {error && <p className="ml-[7.5rem] mt-1 text-[11px] text-alert">{error}</p>}
    </div>
  );
}

function AddressBlock({
  kind,
  address,
  contact,
  errors,
  onChange,
  onContact,
  withContact,
  t,
}: {
  kind: "billing" | "delivery";
  address: Address;
  contact?: Contact;
  errors: FieldErrors;
  onChange: (kind: "billing" | "delivery", key: keyof Address, value: string) => void;
  onContact?: (key: keyof Contact, value: string) => void;
  withContact?: boolean;
  t: Translate;
}) {
  const input = "w-full border border-neutral-400 px-2 py-2 text-[13px] outline-none focus:border-black";
  const err = (key: string) => errors[`${kind}.${key}`];
  return (
    <div className="space-y-2.5">
      <Field label={`${t("First name")} *`} error={err("firstName")}>
        <input className={input} value={address.firstName} onChange={e => onChange(kind, "firstName", e.target.value)} placeholder={t("First name")} autoComplete="given-name" />
      </Field>
      <Field label={`${t("Last name")} *`} error={err("lastName")}>
        <input className={input} value={address.lastName} onChange={e => onChange(kind, "lastName", e.target.value)} placeholder={t("Last name")} autoComplete="family-name" />
      </Field>
      {withContact && contact && onContact && (
        <>
          <Field label={`${t("Email")} *`} error={errors.email}>
            <input className={input} type="email" value={contact.email} onChange={e => onContact("email", e.target.value)} placeholder={t("Email")} autoComplete="email" />
          </Field>
          <Field label={`${t("Country")} *`} error={err("country")}>
            <select className={input} value={address.country} onChange={e => onChange(kind, "country", e.target.value)} autoComplete="country-name">
              {COUNTRIES.map(country => <option key={country}>{country}</option>)}
            </select>
          </Field>
          <Field label={`${t("Address line 1")} *`} error={err("address")}>
            <input className={input} value={address.address} onChange={e => onChange(kind, "address", e.target.value)} placeholder={t("Address line 1")} autoComplete="address-line1" />
          </Field>
          <Field label={t("Address line 2")}>
            <input className={input} value={address.address2 ?? ""} onChange={e => onChange(kind, "address2", e.target.value)} placeholder={t("Address line 2")} autoComplete="address-line2" />
          </Field>
          <Field label={`${t("City")} *`} error={err("city")}>
            <input className={input} value={address.city} onChange={e => onChange(kind, "city", e.target.value)} placeholder={t("City")} autoComplete="address-level2" />
          </Field>
          <Field label={`${t("Postcode")} *`} error={err("postalCode")}>
            <input className={input} value={address.postalCode} onChange={e => onChange(kind, "postalCode", e.target.value)} placeholder="7 digits, for example: 9086500" autoComplete="postal-code" />
          </Field>
          <Field label={`${t("Mobile phone")} *`} error={errors.phone}>
            <input className={input} type="tel" value={contact.phone} onChange={e => onContact("phone", e.target.value)} placeholder={t("Mobile phone")} autoComplete="tel" />
          </Field>
        </>
      )}
      {!withContact && (
        <>
          <Field label={`${t("Country")} *`} error={err("country")}>
            <select className={input} value={address.country} onChange={e => onChange(kind, "country", e.target.value)} autoComplete="country-name">
              {COUNTRIES.map(country => <option key={country}>{country}</option>)}
            </select>
          </Field>
          <Field label={`${t("Address line 1")} *`} error={err("address")}>
            <input className={input} value={address.address} onChange={e => onChange(kind, "address", e.target.value)} placeholder={t("Address line 1")} autoComplete="address-line1" />
          </Field>
          <Field label={t("Address line 2")}>
            <input className={input} value={address.address2 ?? ""} onChange={e => onChange(kind, "address2", e.target.value)} placeholder={t("Address line 2")} autoComplete="address-line2" />
          </Field>
          <Field label={`${t("City")} *`} error={err("city")}>
            <input className={input} value={address.city} onChange={e => onChange(kind, "city", e.target.value)} placeholder={t("City")} autoComplete="address-level2" />
          </Field>
          <Field label={`${t("Postcode")} *`} error={err("postalCode")}>
            <input className={input} value={address.postalCode} onChange={e => onChange(kind, "postalCode", e.target.value)} placeholder="7 digits, for example: 9086500" autoComplete="postal-code" />
          </Field>
        </>
      )}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="min-h-screen bg-white px-4 py-5 font-sans text-black sm:px-8 sm:py-8">{children}</main>;
}
function LoadingState({ label }: { label: string }) { return <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center"><Loader2 className="h-7 w-7 animate-spin" /><p className="text-[12px] uppercase tracking-[0.14em] text-muted">{label}</p></div>; }
function StateCard({ title, message }: { title: string; message: string }) { return <div className="mx-auto max-w-md border border-hairline bg-white p-8 text-center"><h1 className="headline-serif text-3xl">{title}</h1><p className="mt-3 text-[13px] leading-relaxed text-muted">{message}</p><Link href="/" className="btn-outline mt-7">Return to Home</Link></div>; }
function EmptyState() { return <StateCard title="Your bag is empty" message="Add something beautiful before continuing to checkout." />; }

export default function CheckoutPage() {
  return <Suspense fallback={<Shell><LoadingState label="Loading checkout…" /></Shell>}><CheckoutInner /></Suspense>;
}
