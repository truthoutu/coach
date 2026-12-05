"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Minus, Plus, Search, X } from "lucide-react";
import { NAV_ITEMS, NavItem } from "@/lib/nav";
import { useCart } from "@/context/CartContext";
import BrandSwitcher from "./BrandSwitcher";

interface MobileMenuProps { isOpen: boolean; onClose: () => void; onSearch?: () => void; }

const TAB_CONFIG = [
  { label: "New", source: "New Arrivals" }, { label: "Women", source: "Women" }, { label: "Men", source: "Men" },
  { label: "Get Inspired", source: "Coach World" }, { label: "Gifts", source: "Gifts" }, { label: "World", source: "Coach World" },
];

const getItem = (label: string): NavItem => NAV_ITEMS.find((item) => item.label === label) ?? NAV_ITEMS[0];

export default function MobileMenu({ isOpen, onClose, onSearch }: MobileMenuProps) {
  const [activeTab, setActiveTab] = useState("New");
  const [expanded, setExpanded] = useState<string | null>(null);
  const { totalItems } = useCart();
  const activeItem = useMemo(() => getItem(TAB_CONFIG.find((tab) => tab.label === activeTab)?.source ?? "New Arrivals"), [activeTab]);
  const groups = activeItem.groups ?? [{ title: activeItem.label, href: activeItem.href, children: activeItem.children ?? [] }];

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", onKey); };
  }, [isOpen, onClose]);

  useEffect(() => { setExpanded(null); }, [activeTab]);

  if (!isOpen) return null;

  return <div className="fixed inset-0 z-[70] lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
    <aside className="flex h-[100svh] w-full flex-col overflow-hidden bg-white">
      <div className="flex h-[59px] shrink-0 items-end justify-between bg-onyx px-3 text-white sm:px-5">
        <BrandSwitcher />
        <button type="button" onClick={onClose} aria-label="Close menu" className="mb-4 p-1 transition-opacity hover:opacity-60"><X className="h-6 w-6" strokeWidth={1.35} /></button>
      </div>
      <div className="shrink-0 px-4 pb-4 pt-4 sm:px-5">
        <button type="button" onClick={onSearch} className="flex h-11 w-full items-center gap-2.5 rounded-full bg-[#f2f2f2] px-4 text-left text-[13px] text-muted"><Search className="h-4 w-4" strokeWidth={1.4} /> Search</button>
      </div>
      <div className="hide-scrollbar shrink-0 overflow-x-auto border-b border-hairline px-4 sm:px-5">
        <div className="flex min-w-max gap-7">
          {TAB_CONFIG.map((tab) => <button key={tab.label} type="button" onClick={() => setActiveTab(tab.label)} className={`relative whitespace-nowrap pb-3 text-[14px] ${activeTab === tab.label ? "font-bold text-ink after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-ink" : "font-medium text-ink-soft"}`}>{tab.label}</button>)}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-5 pb-28 pt-6">
        <Link href={activeItem.href} onClick={onClose} className="mb-7 block text-[22px] font-semibold leading-tight text-ink">Shop {activeTab}</Link>
        <div className="space-y-7">
          {groups.map((group) => { const isExpanded = expanded === group.title; return <section key={group.title}>
            <button type="button" onClick={() => setExpanded(isExpanded ? null : group.title)} aria-expanded={isExpanded} className="flex w-full items-center justify-between text-left text-[20px] font-medium leading-tight text-ink"><span>{group.title}</span>{isExpanded ? <Minus className="h-5 w-5" strokeWidth={1.4} /> : <Plus className="h-5 w-5" strokeWidth={1.4} />}</button>
            <div className={`grid transition-[grid-template-rows,opacity] duration-200 ${isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}><div className="overflow-hidden"><ul className="space-y-4 pb-2 pt-5">{group.children.map((child) => <li key={`${child.href}-${child.label}`}><Link href={child.href} onClick={onClose} className="block text-[19px] leading-tight text-ink-soft hover:text-ink">{child.label}</Link></li>)}</ul></div></div>
          </section>; })}
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-10 grid h-[68px] grid-cols-3 border-t border-hairline bg-white text-center">
        <Link href="/customer-care" onClick={onClose} className="flex items-center justify-center text-[11px] font-medium uppercase tracking-[0.12em]">Login</Link>
        <button type="button" className="flex items-center justify-center text-[11px] font-medium uppercase tracking-[0.12em]">Portugal / EUR €</button>
        <Link href="/customer-care" onClick={onClose} className="flex items-center justify-center text-[11px] font-medium uppercase tracking-[0.12em]">Help</Link>
      </div>
      <span className="sr-only">Shopping bag contains {totalItems} {totalItems === 1 ? "item" : "items"}</span>
    </aside>
  </div>;
}
