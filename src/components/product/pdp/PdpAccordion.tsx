"use client";

import React, { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

/**
 * Product-details accordion.
 *
 * The panel animates through `grid-template-rows: 0fr → 1fr`, so it eases to
 * the content's natural height without a measuring pass and without the
 * un-animatable `height: auto`. The panel stays mounted, which keeps
 * `aria-controls` pointing at a real element in both states; `overflow-hidden`
 * + `invisible` at rest keep its content out of the tab order.
 */
export default function PdpAccordion({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();

  return (
    <div className="border-b border-hairline">
      <h3>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-4 py-4 text-left text-base font-bold text-ink transition-opacity hover:opacity-60"
        >
          {title}
          <ChevronDown
            className={`h-[18px] w-[18px] shrink-0 text-ink transition-transform duration-300 ease-out ${
              open ? "rotate-180" : "rotate-0"
            }`}
            strokeWidth={1.4}
            aria-hidden="true"
          />
        </button>
      </h3>

      <div
        id={panelId}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div
          className={`overflow-hidden ${open ? "visible" : "invisible"}`}
          aria-hidden={!open}
        >
          <div className="pb-5 pr-6 text-[13px] leading-relaxed text-ink-soft">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
