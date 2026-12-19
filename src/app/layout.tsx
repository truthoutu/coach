import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import { CartProvider } from "@/context/CartContext";
import FloatingChat from "@/components/layout/FloatingChat";
import SecurityGuard from "@/components/layout/SecurityGuard";
import PushProvider from "@/components/notifications/PushProvider";
import { canonicalSiteUrl } from "@/lib/site-url";

const SITE_NAME = "COACH";
const SITE_URL = canonicalSiteUrl();

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Luxury Bags, Shoes & Accessories`,
    template: `%s | ${SITE_NAME}`,
  },
  description:
    "COACH is an independent online boutique for hand-picked luxury bags, shoes, and accessories. Complimentary express shipping and 30-day returns on every order.",
  verification: {
    google: "ur3s7kTvfJ3IpjoQ7y1BbtC4ycStdbnMxcRMot1YVAc",
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: `${SITE_NAME} — Luxury Bags, Shoes & Accessories`,
    description:
      "Hand-picked luxury bags, shoes, and accessories from an independent boutique.",
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — Luxury Bags, Shoes & Accessories`,
    description:
      "Hand-picked luxury bags, shoes, and accessories from an independent boutique.",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon.png", type: "image/png", sizes: "512x512" },
    ],
    apple: "/apple-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col bg-paper text-ink">
        <PushProvider>
          <CartProvider>{children}</CartProvider>
        </PushProvider>
        <FloatingChat />
        <SecurityGuard />
        <Script
          id="adsbygoogle"
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7329184634794291"
          crossOrigin="anonymous"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
