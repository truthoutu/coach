"use client";

import React from "react";
import Link from "next/link";
import NewsletterForm from "./NewsletterForm";
import NotificationOptIn from "@/components/notifications/NotificationOptIn";

/**
 * Legal / navigation grid, in the reference's two-column order (row-major).
 */
const FOOTER_LINKS: { label: string; href: string }[] = [
  { label: "Terms of Use", href: "/terms" },
  { label: "Privacy Policy", href: "/privacy-policy" },
  {
    label: "CA Transparency & UK Modern Slavery Act",
    href: "/ca-transparency",
  },
  { label: "Manage Cookies", href: "/cookies" },
  { label: "Brand Protection", href: "/brand-protection" },
  { label: "Accessibility", href: "/accessibility" },
  { label: "Customer Care", href: "/customer-care" },
  { label: "Warranty & Product Care", href: "/warranty" },
  { label: "Section 172 Statement", href: "/section-172" },
  { label: "Feedback", href: "/feedback" },
  { label: "Site Map", href: "/sitemap" },
];

/** Minimal single-path brand marks — lucide-react ships no brand icons. */
const SOCIAL_ICONS: { label: string; href: string; path: string }[] = [
  {
    label: "Instagram",
    href: "https://www.instagram.com",
    path: "M12 2.2c3.2 0 3.6 0 4.9.1 1.2.1 1.8.3 2.2.4.6.2 1 .5 1.4.9.4.4.7.8.9 1.4.2.4.4 1 .4 2.2.1 1.3.1 1.7.1 4.9s0 3.6-.1 4.9c-.1 1.2-.3 1.8-.4 2.2-.2.6-.5 1-.9 1.4-.4.4-.8.7-1.4.9-.4.2-1 .4-2.2.4-1.3.1-1.7.1-4.9.1s-3.6 0-4.9-.1c-1.2-.1-1.8-.3-2.2-.4-.6-.2-1-.5-1.4-.9-.4-.4-.7-.8-.9-1.4-.2-.4-.4-1-.4-2.2C2.2 15.6 2.2 15.2 2.2 12s0-3.6.1-4.9c.1-1.2.3-1.8.4-2.2.2-.6.5-1 .9-1.4.4-.4.8-.7 1.4-.9.4-.2 1-.4 2.2-.4C8.4 2.2 8.8 2.2 12 2.2zm0 3.6a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4zm0 2.2a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm6.4-2.7a1.45 1.45 0 1 1-2.9 0 1.45 1.45 0 0 1 2.9 0z",
  },
  {
    label: "Facebook",
    href: "https://www.facebook.com",
    path: "M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.7-3.9 1.1 0 2.2.2 2.2.2v2.4h-1.2c-1.2 0-1.6.8-1.6 1.6V12h2.7l-.4 2.9h-2.3v7A10 10 0 0 0 22 12z",
  },
  {
    label: "X",
    href: "https://x.com",
    path: "M17.5 3h3.2l-7 8 8.2 10h-6.4l-4.9-6.4L5 21H1.8l7.4-8.5L1.3 3H8l4.5 5.9L17.5 3zm-1.1 16.1h1.8L7.7 4.8H5.8l10.6 14.3z",
  },
  {
    label: "TikTok",
    href: "https://www.tiktok.com",
    path: "M16.6 2h-3v13.1a2.7 2.7 0 1 1-2.1-2.6V9.4a5.8 5.8 0 1 0 5.1 5.7V8.6a6.6 6.6 0 0 0 3.9 1.3V6.8a3.8 3.8 0 0 1-3.9-3.7V2z",
  },
  {
    label: "YouTube",
    href: "https://www.youtube.com",
    path: "M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4a2.5 2.5 0 0 0-1.8 1.8A26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15.2V8.8L15.5 12 10 15.2z",
  },
];

/**
 * Minimal, centred storefront footer with newsletter signup, social links,
 * legal navigation, and locale/legal details.
 *
 * The boutique's support channels (email + iMessage) are kept as icons in
 * the social row so customers can still reach us.
 */
export default function Footer() {
  return (
    <footer className="mt-auto bg-white">
      {/* Newsletter + consent */}
      <div className="mx-auto w-full max-w-[670px] px-5 pb-12 pt-16 sm:pb-14 sm:pt-20 lg:pb-16 lg:pt-24">
        <h2 className="sr-only">Join our mailing list</h2>
        <NewsletterForm idPrefix="footer" source="footer" />

        {/* Web push opt-in. Renders nothing when the store is unconfigured or the
            browser cannot push, so the footer never offers a dead control. */}
        <NotificationOptIn className="mt-10" />

        {/* Social + support icons */}
        <ul className="mt-11 flex flex-wrap items-center justify-center gap-x-7 gap-y-5 sm:gap-x-8">
          {SOCIAL_ICONS.map((social) => (
            <li key={social.label}>
              <a
                href={social.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={social.label}
                className="block text-ink transition-opacity hover:opacity-60"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-[21px] w-[21px]"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d={social.path} />
                </svg>
              </a>
            </li>
          ))}
          <li>
            <a
              href="mailto:wcoach24@gmail.com"
              aria-label="Email us at wcoach24@gmail.com"
              className="block text-ink transition-opacity hover:opacity-60"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-[21px] w-[21px]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                aria-hidden="true"
              >
                <rect x="2.5" y="4.5" width="19" height="15" rx="1" />
                <path d="m3 6 9 7 9-7" />
              </svg>
            </a>
          </li>
          <li>
            <a
              href="sms:wcoach24@gmail.com"
              aria-label="Message us on iMessage"
              className="block text-ink transition-opacity hover:opacity-60"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-[21px] w-[21px]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                aria-hidden="true"
              >
                <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9.6 9.6 0 0 1-3.3-.6L3 21l1.7-4.3A8 8 0 0 1 3.6 11.5C3.6 6.8 7.5 3 12.3 3S21 6.8 21 11.5z" />
              </svg>
            </a>
          </li>
        </ul>
      </div>

      {/* Legal navigation */}
      <div className="mx-auto w-full max-w-[670px] px-5 pb-16 sm:pb-20 lg:pb-24">
        <ul className="grid grid-cols-2 gap-x-10 gap-y-12 sm:gap-x-20 sm:gap-y-[50px]">
          {FOOTER_LINKS.map((link) => (
            <li key={link.href + link.label}>
              <Link
                href={link.href}
                className="block text-left text-[11px] font-medium uppercase leading-[1.35] tracking-[0.12em] text-ink transition-opacity hover:opacity-60 sm:text-[11.5px]"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {/* Locale + legal identity */}
      <div className="mx-auto w-full max-w-[670px] px-5 pb-16 text-center sm:pb-20">
        <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] uppercase tracking-[0.1em] text-ink">
          <label className="sr-only" htmlFor="footer-country">Country</label>
          <select id="footer-country" defaultValue="Portugal" className="cursor-pointer appearance-none border-0 bg-transparent py-2 text-center uppercase outline-none">
            <option>Portugal</option>
          </select>
          <span aria-hidden="true">·</span>
          <label className="sr-only" htmlFor="footer-currency">Currency</label>
          <select id="footer-currency" defaultValue="EUR €" className="cursor-pointer appearance-none border-0 bg-transparent py-2 text-center uppercase outline-none">
            <option>EUR €</option>
          </select>
          <span aria-hidden="true">·</span>
          <label className="sr-only" htmlFor="footer-language">Language</label>
          <select id="footer-language" defaultValue="English" className="cursor-pointer appearance-none border-0 bg-transparent py-2 text-center uppercase outline-none">
            <option>English</option>
          </select>
        </div>
        <p className="mx-auto mt-6 max-w-[620px] text-[10px] uppercase leading-[1.95] tracking-[0.06em] text-ink">
          &copy;2026 COACH IP HOLDINGS LLC. COACH, COACH SIGNATURE C DESIGN,
          COACH &amp; TAG DESIGN, COACH HORSE &amp; CARRIAGE DESIGN ARE REGISTERED
          TRADEMARKS OF COACH HOLDINGS LLC.
        </p>
      </div>
    </footer>
  );
}
