import type { InputHTMLAttributes } from "react";
import { COUNTRIES } from "@/lib/checkout/countries";
import type { Address } from "@/lib/checkout/types";
import type { FieldErrors } from "@/lib/checkout/validate";
import type { Translate } from "./copy";

type Contact = { email: string; phone: string };

interface Props {
  kind: "billing" | "delivery";
  address: Address;
  onChange: (kind: Props["kind"], key: keyof Address, value: string) => void;
  errors: FieldErrors;
  contact?: { value: Contact; update: (key: keyof Contact, value: string) => void };
  t: Translate;
}

export default function BillingAddressForm({ kind, address, onChange, errors, contact, t }: Props) {
  function field(label: Parameters<Translate>[0], key: keyof Address | keyof Contact, autoComplete: string, wide = false) {
    const isContact = key === "email" || key === "phone";
    const id = isContact ? key : `${kind}.${key}`;
    const error = errors[id];
    const props = {
      id, name: id, className: "checkout-input", autoComplete: `section-${kind} ${autoComplete}`,
      value: isContact ? contact?.value[key] ?? "" : address[key] ?? "",
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => isContact
        ? contact?.update(key, e.target.value) : onChange(kind, key, e.target.value),
      "aria-invalid": Boolean(error),
      "aria-describedby": error ? `${id}-error` : undefined,
    };
    const type: InputHTMLAttributes<HTMLInputElement>["type"] = key === "email" ? "email" : key === "phone" ? "tel" : "text";
    return <div className={wide ? "sm:col-span-2" : undefined}>
      <label htmlFor={id} className="mb-1 block text-xs">{t(label)}</label>
      {key === "country" ? <select {...props}>{COUNTRIES.map(country => <option key={country}>{country}</option>)}</select> : <input {...props} type={type} />}
      {error && <span role="alert" id={`${id}-error`} className="text-xs text-alert">{error}</span>}
    </div>;
  }

  return <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
    {field("First name", "firstName", "given-name")}
    {field("Last name", "lastName", "family-name")}
    {contact && field("Email", "email", "email", true)}
    {field("Country", "country", "country-name", true)}
    {field("Address line 1", "address", "address-line1", true)}
    {field("Address line 2", "address2", "address-line2", true)}
    {field("City", "city", "address-level2")}
    {field("Postcode", "postalCode", "postal-code")}
    {contact && field("Mobile phone", "phone", "tel", true)}
  </div>;
}
