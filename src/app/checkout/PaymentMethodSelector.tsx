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

/**
 * Each method has its own recognisable palette. The tiles stay monochrome until
 * selected (so checkout still reads like a luxury checkout), then the chosen
 * method gets a quiet accent bar and a tinted icon — the same visual language a
 * premium wallet uses, without looking like a payment-processor badge wall.
 */
const METHOD_THEME: Record<string, { accent: string; tint: string }> = {
  card: { accent: "#1a1f71", tint: "#eef0f8" },          // Visa navy
  bitcoin: { accent: "#f7931a", tint: "#fff5e8" },       // Bitcoin orange
  zelle: { accent: "#6d1e78", tint: "#f7eef9" },         // Zelle purple
  chime: { accent: "#0b7a5b", tint: "#eaf7f3" },         // Chime green
  cashapp: { accent: "#00d54b", tint: "#eafbf0" },       // Cash App green
  gift_card: { accent: "#8a5a2b", tint: "#f7f1e8" },     // leather brown
};

export function methodTheme(id: string) {
  return METHOD_THEME[id] ?? { accent: "#2e2e2e", tint: "#f2f2f2" };
}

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
        const theme = methodTheme(method.id);
        return <label
          key={method.id}
          className={`group relative flex min-h-14 cursor-pointer items-center gap-2.5 overflow-hidden border px-3 py-2.5 transition-all ${active ? "border-black shadow-[inset_0_0_0_1px_black]" : "border-neutral-400 hover:border-black hover:bg-neutral-50"}`}
          style={active ? { borderLeft: `4px solid ${theme.accent}`, paddingLeft: "0.7rem" } : undefined}
        >
          <input type="radio" name="payment-method" className="shrink-0 accent-black" checked={selected === method.id} onChange={() => onSelect(method.id)} />
          {Icon ? <span className="flex h-8 w-8 shrink-0 items-center justify-center transition-colors" style={{ color: theme.accent, backgroundColor: active ? theme.tint : "transparent" }}><Icon size={18} aria-hidden /></span> : null}
          <span className="font-semibold leading-tight">{method.id === "card" ? t("Credit / debit card") : method.label}</span>
        </label>;
      })}
    </div>
    {selectedMethod && <p className="mt-2 text-xs text-neutral-600">{selectedMethod.description}</p>}
    {config.unavailableMethods.length > 0 && <p className="mt-2 text-xs text-neutral-600">{config.unavailableMethods.map((method) => `${method.label}: ${method.reason}`).join(" · ")}</p>}
    {config.testMode && <p className="mt-2 text-xs text-neutral-600">{t("Test payment only. No money will be charged.")}</p>}
  </section>;
}
