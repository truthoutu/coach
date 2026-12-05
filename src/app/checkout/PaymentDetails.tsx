"use client";

import { useState } from "react";
import { Bitcoin, Check, Copy, CreditCard, Gift, Landmark, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import { GIFT_CARD_BRANDS, findGiftCardBrand } from "@/lib/gift-card-brands";
import { cardBrandLabel, formatCardNumber, formatExpiry, type CardInput } from "@/lib/checkout/card";
import { formatPrice } from "@/lib/money";
import type { CheckoutConfig, PaymentMethodId } from "@/lib/checkout/types";
import type { Translate } from "./copy";

export interface GiftCardInput {
  brand: string;
  code: string;
  pin: string;
  claimedValue: string;
}

export interface PaymentDetailsProps {
  config: CheckoutConfig;
  method: PaymentMethodId;
  total: number;
  currency: string;
  card: CardInput;
  onCardChange: (patch: Partial<CardInput>) => void;
  giftCard: GiftCardInput;
  onGiftCardChange: (patch: Partial<GiftCardInput>) => void;
  errors: Record<string, string>;
  t: Translate;
}

const INPUT = "w-full border border-neutral-400 px-2 py-2 text-[13px] outline-none focus:border-black";
const LABEL = "mb-1 block text-[11px] uppercase tracking-wider text-neutral-600";

const ICONS: Record<string, typeof CreditCard> = {
  card: CreditCard,
  bitcoin: Bitcoin,
  zelle: Landmark,
  chime: Smartphone,
  cashapp: Wallet,
  gift_card: Gift,
};

/**
 * The per-method detail panel that opens under the payment tiles.
 *
 * This is the screen that used to be missing: choosing "Credit / debit card"
 * merely drew a border around a radio button and told the shopper to press Pay,
 * with nowhere to type a card. Now every method explains itself the moment it is
 * selected — card fields, the merchant's Bitcoin address / Zelle recipient /
 * $cashtag with a copy button, or the gift-card form.
 */
export default function PaymentDetails({
  config, method, total, currency, card, onCardChange, giftCard, onGiftCardChange, errors, t,
}: PaymentDetailsProps) {
  const Icon = ICONS[method] ?? CreditCard;
  const manual = config.manualPayments.find((details) => details.method === method);

  return (
    <section aria-live="polite" className="mt-3 border border-neutral-300 p-4">
      <div className="flex items-start gap-2 border-b border-neutral-200 pb-2">
        <Icon size={18} aria-hidden className="mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-[13px] font-bold">
            {method === "card" ? t("Credit / debit card") : manual?.label ?? method}
          </p>
          {manual?.description && <p className="text-[11px] text-neutral-600">{manual.description}</p>}
        </div>
      </div>

      {method === "card" && (
        <CardPanel config={config} card={card} onChange={onCardChange} errors={errors} total={total} currency={currency} />
      )}
      {method === "gift_card" && (
        <GiftCardPanel giftCard={giftCard} onChange={onGiftCardChange} errors={errors} />
      )}
      {method !== "card" && method !== "gift_card" && manual && (
        <ManualPanel details={manual} total={total} currency={currency} />
      )}
    </section>
  );
}

/** Card number / name / expiry / CVC, with inline brand detection. */
function CardPanel({ config, card, onChange, errors, total, currency }: {
  config: CheckoutConfig;
  card: CardInput;
  onChange: (patch: Partial<CardInput>) => void;
  errors: Record<string, string>;
  total: number;
  currency: string;
}) {
  // A real provider collects the card on its own hosted page. Only the local
  // sandbox needs the fields here, and there they are genuinely used.
  if (config.provider !== "sandbox") {
    return (
      <div className="space-y-2 pt-3">
        <p className="flex items-center gap-2 text-[13px] font-semibold">
          <ShieldCheck size={16} aria-hidden /> {formatPrice(total, currency)} · secure card payment
        </p>
        <p className="text-[12px] leading-relaxed text-neutral-700">
          You will be taken to our payment provider&apos;s encrypted page to enter your card. Nothing is
          charged until you confirm there, and your card number never reaches our servers.
        </p>
        <p className="text-[11px] text-neutral-600">Visa · Mastercard · American Express · Discover</p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 pt-3">
      <div>
        <label className={LABEL} htmlFor="card-number">Card number</label>
        <div className="relative">
          <input
            id="card-number"
            className={`${INPUT} pr-20 font-mono`}
            inputMode="numeric"
            autoComplete="cc-number"
            placeholder="4242 4242 4242 4242"
            value={card.number}
            onChange={(event) => onChange({ number: formatCardNumber(event.target.value) })}
            aria-invalid={Boolean(errors["card.number"])}
          />
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] uppercase tracking-wider text-neutral-500">
            {cardBrandLabel(card.number)}
          </span>
        </div>
        {errors["card.number"] && <p className="mt-1 text-[11px] text-alert">{errors["card.number"]}</p>}
      </div>

      <div>
        <label className={LABEL} htmlFor="card-name">Name on card</label>
        <input
          id="card-name"
          className={INPUT}
          autoComplete="cc-name"
          placeholder="As printed on the card"
          value={card.name}
          onChange={(event) => onChange({ name: event.target.value })}
          aria-invalid={Boolean(errors["card.name"])}
        />
        {errors["card.name"] && <p className="mt-1 text-[11px] text-alert">{errors["card.name"]}</p>}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={LABEL} htmlFor="card-expiry">Expiry</label>
          <input
            id="card-expiry"
            className={`${INPUT} font-mono`}
            inputMode="numeric"
            autoComplete="cc-exp"
            placeholder="MM/YY"
            value={card.expiry}
            onChange={(event) => onChange({ expiry: formatExpiry(event.target.value) })}
            aria-invalid={Boolean(errors["card.expiry"])}
          />
          {errors["card.expiry"] && <p className="mt-1 text-[11px] text-alert">{errors["card.expiry"]}</p>}
        </div>
        <div>
          <label className={LABEL} htmlFor="card-cvc">Security code</label>
          <input
            id="card-cvc"
            className={`${INPUT} font-mono`}
            inputMode="numeric"
            autoComplete="cc-csc"
            placeholder="CVC"
            value={card.cvc}
            onChange={(event) => onChange({ cvc: event.target.value.replace(/\D/g, "").slice(0, 4) })}
            aria-invalid={Boolean(errors["card.cvc"])}
          />
          {errors["card.cvc"] && <p className="mt-1 text-[11px] text-alert">{errors["card.cvc"]}</p>}
        </div>
      </div>

    </div>
  );
}

/** Gift card brand / code / PIN / claimed balance. */
function GiftCardPanel({ giftCard, onChange, errors }: {
  giftCard: GiftCardInput;
  onChange: (patch: Partial<GiftCardInput>) => void;
  errors: Record<string, string>;
}) {
  const brand = findGiftCardBrand(giftCard.brand);

  return (
    <div className="space-y-2.5 pt-3">
      <div>
        <label className={LABEL} htmlFor="gift-brand">Card brand</label>
        <select
          id="gift-brand"
          className={INPUT}
          value={giftCard.brand}
          onChange={(event) => onChange({ brand: event.target.value })}
        >
          {GIFT_CARD_BRANDS.map((option) => (
            <option key={option.id} value={option.id}>{option.label}</option>
          ))}
        </select>
      </div>

      <div>
        <label className={LABEL} htmlFor="gift-code">Gift card code</label>
        <input
          id="gift-code"
          className={`${INPUT} font-mono uppercase`}
          autoComplete="off"
          spellCheck={false}
          placeholder={brand ? `${brand.minCodeLength}–${brand.maxCodeLength} characters` : "Gift card code"}
          value={giftCard.code}
          onChange={(event) => onChange({ code: event.target.value })}
          aria-invalid={Boolean(errors["giftCard.code"])}
        />
        {errors["giftCard.code"] && <p className="mt-1 text-[11px] text-alert">{errors["giftCard.code"]}</p>}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={LABEL} htmlFor="gift-pin">PIN (if any)</label>
          <input
            id="gift-pin"
            className={`${INPUT} font-mono`}
            autoComplete="off"
            inputMode="numeric"
            placeholder="Optional"
            value={giftCard.pin}
            onChange={(event) => onChange({ pin: event.target.value })}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="gift-value">Balance on card</label>
          <input
            id="gift-value"
            className={`${INPUT} font-mono`}
            inputMode="decimal"
            placeholder="Optional"
            value={giftCard.claimedValue}
            onChange={(event) => onChange({ claimedValue: event.target.value.replace(/[^\d.]/g, "") })}
          />
        </div>
      </div>

      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-neutral-600">
        <ShieldCheck size={13} aria-hidden className="mt-0.5 shrink-0" />
        Your code is encrypted before it is stored and redeemed by our team. We never ask for it anywhere
        else — if someone does, it is not us.
      </p>
    </div>
  );
}


/**
 * Bitcoin / Zelle / Chime / Cash App: the amount, the destination with a copy
 * button, and the four steps that turn "send us money" into a checkout.
 */
function ManualPanel({ details, total, currency }: {
  details: CheckoutConfig["manualPayments"][number];
  total: number;
  currency: string;
}) {
  return (
    <div className="space-y-3 pt-3">
      <div className="flex items-baseline justify-between gap-3 border-b border-neutral-200 pb-2">
        <span className="text-[11px] uppercase tracking-wider text-neutral-600">Send exactly</span>
        <span className="text-lg font-bold">{formatPrice(total, currency)}</span>
      </div>

      {details.fields.length > 0 ? (
        <div className="space-y-2">
          {details.fields.map((field) => <CopyRow key={field.label} label={field.label} value={field.value} />)}
        </div>
      ) : (
        <p className="border border-dashed border-neutral-400 p-3 text-[12px] leading-relaxed text-neutral-700">
          The receiving account is not published on the site yet. Place the order and our team will post it
          in your live order thread within minutes.
        </p>
      )}

      <ol className="space-y-1.5">
        {details.steps.map((step, index) => (
          <li key={step} className="flex gap-2 text-[12px] leading-relaxed text-neutral-700">
            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border border-neutral-400 text-[10px] font-bold">
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>

      {details.note && <p className="text-[11px] leading-relaxed text-neutral-600">{details.note}</p>}
    </div>
  );
}

/** A labelled value with a copy button that degrades to execCommand. */
function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const area = document.createElement("textarea");
        area.value = value;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        document.body.removeChild(area);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* The value stays selectable, so a failed copy is not fatal. */
    }
  };

  return (
    <div>
      <p className="mb-1 text-[11px] uppercase tracking-wider text-neutral-600">{label}</p>
      <div className="flex items-stretch gap-1">
        <p className="min-w-0 flex-1 select-all break-all border border-neutral-400 px-2 py-2 font-mono text-[12px] leading-relaxed">
          {value}
        </p>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={`Copy ${label}`}
          className="flex w-11 shrink-0 items-center justify-center border border-neutral-400 transition-colors hover:border-black"
        >
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
        </button>
      </div>
    </div>
  );
}

