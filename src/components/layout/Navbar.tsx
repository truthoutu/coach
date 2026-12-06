"use client";

import { Search, Globe2 } from "lucide-react";
import { useState } from "react";
import BrandSwitcher from "./BrandSwitcher";
import CartDrawer from "./CartDrawer";
import DesktopNav from "./DesktopNav";
import MobileMenu from "./MobileMenu";
import SearchOverlay from "./SearchOverlay";
import ShoppingBagButton from "./ShoppingBagButton";
import AccountButton from "./AccountButton";
import { WishlistButton } from "./WishlistButton";
import { useCart } from "@/context/CartContext";

const ICON_BTN = "inline-flex items-center justify-center p-1 transition-opacity hover:opacity-60";

function MobileUtilityGlyph() {
  return <span className="flex items-center gap-[3px]"><span aria-hidden="true" className="flex h-[11px] w-[13px] flex-col justify-between"><span className="h-px w-full bg-current" /><span className="h-px w-full bg-current" /><span className="h-px w-full bg-current" /></span><Search className="h-5 w-5" strokeWidth={1.2} /></span>;
}

export default function Navbar() {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const { totalItems } = useCart();

  return <>
    <header className="sticky inset-x-0 top-0 z-50 bg-white">
      <div className="hidden h-[49px] bg-onyx text-white lg:block"><div className="flex h-full items-end justify-center"><BrandSwitcher /></div></div>
      <div className="hidden h-[70px] border-b border-hairline bg-white lg:block"><div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-8 xl:px-12">
        <button type="button" className="flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-ink-soft hover:text-ink" aria-label="Choose country and language"><Globe2 className="h-4 w-4" strokeWidth={1.2} /> Portugal / English</button>
        <span className="wordmark text-[25px] text-ink">Coach</span>
        <div className="flex items-center gap-5 text-ink"><button type="button" onClick={() => setIsSearchOpen(true)} aria-label="Search" className="flex items-center gap-2 border-b border-ink pb-1 text-[10px] uppercase tracking-[0.14em]">Search <Search className="h-4 w-4" strokeWidth={1.2} /></button><WishlistButton /><AccountButton /><ShoppingBagButton count={totalItems} onOpen={() => setIsCartOpen(true)} /></div>
      </div></div>
      <div className="hidden bg-white lg:block"><DesktopNav /></div>
      <div className="flex h-[59px] items-stretch justify-between bg-onyx px-3 text-white sm:px-5 lg:hidden"><BrandSwitcher /><div className="flex items-center gap-3"><ShoppingBagButton count={totalItems} tone="dark" onOpen={() => setIsCartOpen(true)} /><button type="button" onClick={() => setIsMenuOpen(true)} aria-label="Open menu and search" aria-expanded={isMenuOpen} className={ICON_BTN}><MobileUtilityGlyph /></button></div></div>
    </header>
    <SearchOverlay isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
    <MobileMenu isOpen={isMenuOpen} onClose={() => setIsMenuOpen(false)} onSearch={() => setIsSearchOpen(true)} />
    <CartDrawer isOpen={isCartOpen} onClose={() => setIsCartOpen(false)} />
  </>;
}
