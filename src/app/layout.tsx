import type { Metadata } from "next";
import { Work_Sans, EB_Garamond } from "next/font/google";
import "./globals.css";
import { CartProvider } from "@/context/CartContext";
import FloatingChat from "@/components/layout/FloatingChat";
import SecurityGuard from "@/components/layout/SecurityGuard";
import {
  SITE_NAME,
  SITE_URL,
  SITE_IMAGE,
  SITE_DESCRIPTION,
  buildHreflangAlternates,
  buildOrganizationJsonLd,
} from "@/lib/seo";

// Work Sans — the UI grotesque: navigation, labels, product metadata, buttons.
const workSans = Work_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

// EB Garamond — the editorial serif: wordmark and storytelling headlines.
const ebGaramond = EB_Garamond({
  variable: "--font-serif",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Luxury Bags, Shoes & Accessories`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: [
    "luxury bags",
    "designer handbags",
    "Coach inspired bags",
    "luxury shoes",
    "leather accessories",
    "online boutique",
    "handbags USA",
    "handbags Canada",
    "handbags Australia",
    "luxury bags Switzerland",
    "handbags Philippines",
    "designer bags Hungary",
    "luxury bags Poland",
  ],
  authors: [{ name: SITE_NAME }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  alternates: {
    canonical: "/",
    languages: buildHreflangAlternates("/"),
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: `${SITE_NAME} — Luxury Bags, Shoes & Accessories`,
    description:
      "Hand-picked luxury bags, shoes, and accessories from an independent boutique. Ships to the US, Canada, Switzerland, Philippines, Australia, Hungary & Poland.",
    images: [
      {
        url: SITE_IMAGE,
        width: 1200,
        height: 630,
        alt: `${SITE_NAME} homepage`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — Luxury Bags, Shoes & Accessories`,
    description:
      "Hand-picked luxury bags, shoes, and accessories from an independent boutique.",
    images: [SITE_IMAGE],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: "/icon.svg",
  },
  other: {
    "geo.region": "US;CA;CH;PH;AU;HU;PL",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const orgJsonLd = buildOrganizationJsonLd();

  return (
    <html
      lang="en"
      className={`${workSans.variable} ${ebGaramond.variable} h-full antialiased`}
    >
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-paper text-ink">
        <CartProvider>{children}</CartProvider>
        <FloatingChat />
        <SecurityGuard />
      </body>
    </html>
  );
}
