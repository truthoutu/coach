import type { ComponentType } from "react";
import { Bitcoin, CreditCard, Gift, Landmark, Smartphone, Wallet } from "lucide-react";
import type { CheckoutConfig } from "@/lib/checkout/types";
import type { Translate } from "./copy";

type IconProps = { size?: number; className?: string; "aria-hidden"?: boolean };

/** One icon per method, so the tiles are recognisable at a glance. */
const ICONS: Record<string, ComponentType<IconProps>> = {
  card: CreditCard,
  bitcoin: Bitcoin,
  zelle: Landmark,
  chime: Smartphone,
  cashapp: Wallet,
  gift_card: Gift,
};

export default function PaymentMethodSelector({ config, selected, onSelect, t }: {
  config: CheckoutConfig;
  selected: string | null;
  onSelect: (id: string) => void;
  t: Translate;
}) {
  const selectedMethod = config.methods.find((method) => method.id === selected) ?? null;

  return <section>
    <h2>{t("Payment method")}</h2>
    {config.methods.length === 0 && <p>{t("Online payment is currently unavailable.")}</p>}
    <div role="radiogroup" aria-label={t("Payment method")} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {config.methods.map(method => {
        const Icon = ICONS[method.id];
        const active = selected === method.id;
        return <label key={method.id} className={`flex min-h-12 cursor-pointer items-center gap-2 border px-3 py-2 transition-colors ${active ? "border-black shadow-[inset_0_0_0_1px_black]" : "border-neutral-400 hover:border-black"}`}>
        <input type="radio" name="payment-method" className="shrink-0" checked={selected === method.id} onChange={() => onSelect(method.id)} />
        {Icon ? <Icon size={18} aria-hidden className="shrink-0" /> : null}
        <span className="font-semibold leading-tight">{method.id === "card" ? t("Credit / debit card") : method.label}</span>
      </label>; })}
    </div>
    {selectedMethod && <p className="mt-2 text-xs text-neutral-600">{selectedMethod.description}</p>}
    {config.unavailableMethods.length > 0 && <p className="mt-2 text-xs text-neutral-600">{config.unavailableMethods.map((method) => `${method.label}: ${method.reason}`).join(" · ")}</p>}
    {config.testMode && <p className="mt-2 text-xs text-neutral-600">{t("Test payment only. No money will be charged.")}</p>}
  </section>;
}
