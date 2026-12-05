"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import SectionHeading from "./SectionHeading";

interface Campaign {
  id: string;
  title: string;
  subtitle?: string;
  image: string;
  link: string;
}

const FALLBACK_CAMPAIGNS: Campaign[] = [
  {
    id: "1",
    title: "Shop Women's",
    subtitle: "",
    image: "https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?q=80&w=1200&auto=format&fit=crop",
    link: "/category/women",
  },
  {
    id: "2",
    title: "Shop New Arrivals",
    subtitle: "",
    image: "https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?q=80&w=1200&auto=format&fit=crop",
    link: "/category/new-arrivals",
  },
  {
    id: "3",
    title: "Shop Wallets & Wristlets",
    subtitle: "",
    image: "https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?q=80&w=1200&auto=format&fit=crop",
    link: "/category/wallets",
  },
  {
    id: "4",
    title: "Shop Shoes",
    subtitle: "",
    image: "https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?q=80&w=1200&auto=format&fit=crop",
    link: "/category/shoes",
  },
];

/** Replaceable editorial tile used to complete the grid. */
const STATIC_TILE = {
  id: "static-gifts-tile",
  title: "Shop Gifts",
  subtitle: "",
  image: "https://images.unsplash.com/photo-1549465220-1a8b9238cd48?q=80&w=1200&auto=format&fit=crop",
  link: "/category/gifts",
};

function resolveLink(link: string | undefined): string {
  if (!link || link === "#" || link === "") return "/category/women-bags";
  return link;
}

/**
 * Editorial campaign section. Campaigns still load from /api/campaigns
 * (admin-managed) with the original fallback set; the "accessories" filter
 * from the previous implementation is preserved.
 */
export default function CampaignGrid() {
  const [campaigns, setCampaigns] = useState<Campaign[]>(FALLBACK_CAMPAIGNS);

  useEffect(() => {
    async function loadCampaigns() {
      try {
        const res = await fetch("/api/campaigns");
        if (res.ok) {
          const data = await res.json();
          const filtered = data.filter(
            (item: Campaign) => item.title.toLowerCase() !== "accessories"
          );
          if (filtered && filtered.length > 0) {
            setCampaigns(filtered);
          }
        }
      } catch (err) {
        console.error("Failed to load campaigns from database:", err);
      }
    }
    loadCampaigns();
  }, []);

  const displayCampaigns = campaigns.slice(0, 4);

  return (
    <section className="py-14 lg:py-20">
      {/* Announcement band */}
      <div className="bg-white text-ink text-center py-6 mb-10">
        <h2 className="text-2xl sm:text-3xl font-light tracking-wide" style={{ fontFamily: 'serif' }}>
          CROSS OFF YOUR LIST
        </h2>
      </div>

      {/* Grid layout: 2 columns */}
      <div className="px-5 sm:px-8 lg:px-12 max-w-[1600px] mx-auto">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:gap-5">
          {displayCampaigns.map((campaign) => (
            <CampaignTile key={campaign.id} campaign={campaign} />
          ))}
        </div>
      </div>
    </section>
  );
}

function CampaignTile({
  campaign,
}: {
  campaign: Campaign;
  tall?: boolean;
}) {
  return (
    <Link
      href={resolveLink(campaign.link)}
      className="group relative block w-full overflow-hidden bg-canvas"
    >
      <div className="relative aspect-[3/4]">
        <Image
          src={campaign.image}
          alt={campaign.title}
          fill
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 50vw, 33vw"
          className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.05]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
        <div className="absolute inset-x-0 bottom-4 px-4 text-center">
          <div className="inline-block bg-white px-4 py-2">
            <h3 className="text-xs sm:text-sm font-normal text-ink whitespace-nowrap">
              {campaign.title}
            </h3>
          </div>
        </div>
      </div>
    </Link>
  );
}
