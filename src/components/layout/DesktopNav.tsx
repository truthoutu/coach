"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NAV_ITEMS, NavItem } from "@/lib/nav";

/** NAV_ITEMS labels are stored uppercase; look them up case-insensitively so a
 * change of casing in `src/lib/nav.ts` cannot silently collapse every tab onto
 * the first entry. */
const findItem = (label: string): NavItem =>
  NAV_ITEMS.find((item) => item.label.toLowerCase() === label.toLowerCase()) ?? NAV_ITEMS[0];
/**
 * Primary row, in the reference storefront's order and wording:
 * New · Women · Men · Get Inspired · Gifts · Coach World.
 * `label` only changes what is rendered — the menu, href and children always
 * come from the matching NAV_ITEMS entry.
 */
const DESKTOP_ITEMS: NavItem[] = [
  { ...findItem("NEW"), label: "New" },
  findItem("WOMEN"),
  findItem("MEN"),
  { ...findItem("GET INSPIRED"), label: "Get Inspired" },
  findItem("GIFTS"),
  { ...findItem("COACH WORLD"), label: "Coach World" },
];
const HOVER_DELAY = 90;

export default function DesktopNav() {
  const pathname = usePathname() ?? "/";
  const [active, setActive] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimer = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  const openAfterIntent = (index: number) => { clearTimer(); timer.current = setTimeout(() => setActive(index), HOVER_DELAY); };
  const close = () => { clearTimer(); setActive(null); };
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); }; window.addEventListener("keydown", onKey); return () => { window.removeEventListener("keydown", onKey); clearTimer(); }; }, []);
  const current = active === null ? null : DESKTOP_ITEMS[active];

  return (
    <nav aria-label="Primary" className="relative w-full" onMouseLeave={close} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close(); }}>
      <ul className="mx-auto flex h-[50px] max-w-[980px] items-center justify-center gap-8 px-6 xl:gap-14">
        {DESKTOP_ITEMS.map((item, index) => {
          const selected = active === index;
          const isCurrent = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return <li key={`${item.label}-${item.href}`} className="flex h-full items-center"><Link href={item.href} onMouseEnter={() => openAfterIntent(index)} onFocus={() => openAfterIntent(index)} onClick={close} aria-expanded={selected} className={`relative whitespace-nowrap py-3 text-[10.5px] font-medium uppercase tracking-[0.13em] text-ink after:absolute after:inset-x-0 after:bottom-1 after:h-px after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-200 hover:after:scale-x-100 focus-visible:after:scale-x-100 ${selected || isCurrent ? "after:scale-x-100" : ""}`}>{item.label}</Link></li>;
        })}
      </ul>
      <div className={`absolute inset-x-0 top-full z-50 bg-white transition-[opacity,visibility] duration-200 ease-out ${current ? "visible opacity-100" : "invisible opacity-0"}`} onMouseEnter={() => clearTimer()} aria-hidden={!current}>
        {current && <div className="mx-auto grid h-[326px] max-w-[1180px] grid-cols-[minmax(0,1fr)_minmax(320px,420px)] gap-20 px-10 py-9 xl:px-16">
          <div className="grid content-start grid-cols-2 gap-x-14 gap-y-7">
            {(current.groups ?? [{ title: current.label, href: current.href, children: current.children ?? [] }]).map((group) => <div key={`${current.label}-${group.title}`}><Link href={group.href} onClick={close} className="text-label text-ink hover:underline underline-offset-4">{group.title}</Link><ul className="mt-4 space-y-2.5">{group.children.slice(0, 7).map((child) => <li key={`${child.href}-${child.label}`}><Link href={child.href} onClick={close} className="font-serif text-[15px] leading-tight text-ink-soft transition-colors hover:text-ink hover:underline underline-offset-4">{child.label}</Link></li>)}</ul></div>)}
          </div>
          {current.editorial && <Link href={current.editorial.href} onClick={close} className="group relative block h-[258px] overflow-hidden"><Image src={current.editorial.image} alt={current.editorial.title} fill sizes="420px" className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" /><div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/45 via-black/5 to-transparent p-6 text-white"><span className="text-[10px] uppercase tracking-[0.16em]">{current.editorial.eyebrow}</span><span className="mt-2 font-serif text-2xl leading-tight">{current.editorial.title}</span><span className="mt-4 text-[11px] uppercase tracking-[0.14em] underline underline-offset-4">{current.editorial.cta}</span></div></Link>}
          {!current.editorial && current.megaMenuImage && <Link href={current.href} onClick={close} className="group relative block h-[258px] overflow-hidden"><Image src={current.megaMenuImage} alt={current.label} fill sizes="420px" className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" /><div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/45 via-black/5 to-transparent p-6 text-white"><span className="text-[10px] uppercase tracking-[0.16em]">{current.label}</span><span className="mt-4 text-[11px] uppercase tracking-[0.14em] underline underline-offset-4">Shop {current.label}</span></div></Link>}
        </div>}
      </div>
    </nav>
  );
}
